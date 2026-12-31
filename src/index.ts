import type { FingerprintIQConfig, IdentifyResponse, IdentifyPayload, IdentifyOptions, CacheConfig, AnalyticsEvent, TrackBatchOptions, TrackOptions, TrackResponse } from "./types";
import { collectFast, collectLate, collectSlow, missingFrom, type CollectOptions, type SignalName } from "./collect";
import { breathe, sleep, whenIdle } from "./schedule";
import { ENOUGH_BEHAVIOR_MS, trackBehavior } from "./signals/behavior";
import { maskUrl } from "./mask-secrets";
import { readNetwork } from "./signals/network";
import { initWalletListener, getDiscoveredAddresses, onWalletAddress } from "./signals/wallet-connect";
import { fetchPastPageExit } from "./transport";
import { SDK_VERSION } from "./version";
import { clearVisitorToken, readVisitorToken, writeVisitorToken } from "./visitor-token";

const DEFAULT_ENDPOINT = "https://fingerprintiq.com";
const DEFAULT_TIMEOUT = 5_000;
const WALLET_LINK_DEBOUNCE_MS = 300;

/**
 * Identify calls on the wire, per project. Two at once from a browser we have
 * never seen would each be given a new visitor ID (React StrictMode mounts
 * twice; so do two components using the hook), so identical calls share one
 * request and different ones wait their turn.
 */
const inFlight = new Map<string, { options: string; response: Promise<IdentifyResponse> }>();

export default class FingerprintIQ {
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly timeout: number;
  private readonly collect: CollectOptions;
  private readonly cache: CacheConfig | false;
  private readonly persistence: "none" | "auto" | "storage";

  // Tracks the visitorId returned from the most recent identify() call.
  // Wallet-link auto-sync only runs once we have a visitor to attach to.
  private lastVisitorId: string | null = null;
  private walletLinkPending = new Set<string>();
  private walletLinkTimer: ReturnType<typeof setTimeout> | null = null;
  private walletAutoLinkUnsub: (() => void) | null = null;

  constructor(config: FingerprintIQConfig) {
    if (!config.apiKey) throw new Error("apiKey is required");
    this.apiKey = config.apiKey;
    this.endpoint = (config.endpoint ?? DEFAULT_ENDPOINT).replace(/\/$/, "");
    // A path on the site itself. The browser's record of requests holds full addresses.
    if (this.endpoint.startsWith("/") && typeof location !== "undefined") this.endpoint = location.origin + this.endpoint;
    this.timeout = config.timeout ?? DEFAULT_TIMEOUT;
    this.collect = { detectWallets: config.detectWallets ?? true, detectDevTools: config.detectDevTools };
    this.cache = config.cache ?? false;
    this.persistence = config.persistence ?? "none";
    if (typeof window !== "undefined") trackBehavior();
    if (this.collect.detectWallets) {
      initWalletListener();
      this.subscribeToWalletAddresses();
    }
  }

  private subscribeToWalletAddresses(): void {
    if (this.walletAutoLinkUnsub) return;
    this.walletAutoLinkUnsub = onWalletAddress((address) => {
      // Wallet-link enrichment accepts EVM addresses only.
      if (!/^0x[a-f0-9]{40}$/.test(address)) return;
      this.walletLinkPending.add(address);
      this.scheduleWalletLink();
    });
  }

  private scheduleWalletLink(): void {
    if (!this.lastVisitorId) return; // wait until first identify() returns
    if (this.walletLinkTimer) clearTimeout(this.walletLinkTimer);
    this.walletLinkTimer = setTimeout(() => {
      this.walletLinkTimer = null;
      void this.flushWalletLink();
    }, WALLET_LINK_DEBOUNCE_MS);
  }

  private async flushWalletLink(): Promise<void> {
    const visitorId = this.lastVisitorId;
    if (!visitorId) return;
    const addresses = Array.from(this.walletLinkPending);
    if (addresses.length === 0) return;
    this.walletLinkPending.clear();

    try {
      await fetch(`${this.endpoint}/v1/identify/wallet-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": this.apiKey },
        body: JSON.stringify({ visitorId, walletAddresses: addresses }),
        credentials: "include",
        keepalive: true,
      });
    } catch {
      // Best-effort. If it fails the addresses are still in the local Set
      // and will ride along on the next identify() call.
      for (const addr of addresses) this.walletLinkPending.add(addr);
    }
  }

  /**
   * Read what can be read ahead while the page is idle, so that a later
   * `identify({ complete: true })` hardly waits. Sends us nothing, and never
   * rejects: nobody waits for it, and identify() reads again what is missing.
   * @param signal Stops it before the next reading, for a form that is gone.
   */
  async prepare(signal?: AbortSignal): Promise<void> {
    try {
      await whenIdle();
      if (signal?.aborted) return;
      await collectFast(this.collect);
      await collectSlow(whenIdle, signal);
    } catch {}
  }

  async identify(options?: IdentifyOptions): Promise<IdentifyResponse> {
    if (this.cache) {
      const cached = this.readCache();
      if (cached) return { ...cached, cacheHit: true };
    }

    const lane = `${this.endpoint}|${this.apiKey}`;
    const key = JSON.stringify([options?.tag, options?.linkedId, options?.complete, this.persistence]);
    const running = inFlight.get(lane);
    if (running?.options === key) {
      const shared = await running.response;
      this.remember(shared);
      return shared;
    }

    const response = (running ? running.response.catch(() => {}) : Promise.resolve())
      .then(() => this.requestIdentify(options));
    const entry = { options: key, response };
    inFlight.set(lane, entry);
    try {
      return await response;
    } finally {
      if (inFlight.get(lane) === entry) inFlight.delete(lane);
    }
  }

  /** Forget this browser. Call it when a visitor withdraws consent. */
  clearVisitorToken(): void {
    clearVisitorToken(this.apiKey);
    // The last answer names the visitor and holds a token too. Another page of this site may keep it elsewhere.
    for (const storage of ["localStorage", "sessionStorage"] as const) {
      try { window[storage].removeItem(this.getCacheKey()); } catch {}
    }
  }

  private remember(result: IdentifyResponse): void {
    if (!result?.visitorId) return;
    this.lastVisitorId = result.visitorId;
    // Addresses that arrived while identify() was running can be sent now.
    if (this.walletLinkPending.size > 0) this.scheduleWalletLink();
  }

  private async requestIdentify(options?: IdentifyOptions): Promise<IdentifyResponse> {
    const end = performance.now() + (options?.timeout ?? this.timeout);
    const timeLeft = () => Math.max(0, end - performance.now());
    let signals = await collectFast(this.collect);
    let pending = missingFrom(signals);
    if (options?.complete) {
      // Some devices take seconds to list their voices. The request needs its half of
      // the time, so what is not ready by then comes after it, as always.
      await Promise.race([collectSlow(breathe), sleep(timeLeft() / 2)]);
      signals = { ...signals, ...collectLate(pending, this.collect) };
      pending = missingFrom(signals);
    }

    const payload: IdentifyPayload = {
      signals,
      sdk: SDK_VERSION,
      pending: pending.length > 0 ? pending : undefined,
      timestamp: Date.now(),
      url: maskUrl(globalThis.location?.href) ?? "",
      referrer: maskUrl(globalThis.document?.referrer) ?? "",
      tag: options?.tag,
      linkedId: options?.linkedId,
    };
    const walletAddresses = getDiscoveredAddresses();
    if (walletAddresses.length > 0) payload.walletAddresses = walletAddresses;
    if (this.persistence !== "none") {
      payload.persistence = this.persistence === "auto" ? "auto" : true;
      const token = readVisitorToken(this.apiKey);
      if (token) payload.visitorToken = token;
    }

    const [{ followUp, ...result }, headers] = await this.post("/v1/identify", payload, timeLeft(), async (response) => {
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`FingerprintIQ API error (${response.status}): ${errorBody || response.statusText}`);
      }
      return [(await response.json()) as IdentifyResponse & { followUp?: string }, response.headers] as const;
    });
    if (followUp) void this.sendFollowUp(followUp, pending).catch(() => {});
    if (this.cache) this.writeCache(result);
    if (this.persistence !== "none" && result.visitorToken) {
      writeVisitorToken(this.apiKey, result.visitorToken, headers.has("x-fiq-cookie"));
    }
    this.remember(result);
    return result;
  }

  /**
   * The slow signals and a few seconds of behaviour, once and without a retry.
   * If the visitor leaves first, what we have goes out at that moment.
   */
  private async sendFollowUp(followUp: string, pending: SignalName[]): Promise<void> {
    const enoughBehavior = sleep(ENOUGH_BEHAVIOR_MS - trackBehavior().elapsedMs);
    await new Promise<unknown>((resolve) => {
      window.addEventListener("pagehide", resolve, { once: true });
      void Promise.all([collectSlow(whenIdle), enoughBehavior]).then(resolve);
    });
    const signals = { ...collectLate(pending, this.collect), ...readNetwork(`${this.endpoint}/v1/identify`) };
    await this.post("/v1/identify/follow-up", { followUp, signals }, this.timeout, async () => {});
  }

  /** `read` is inside the time limit too, because an answer can stall half way. */
  private async post<T>(path: string, body: object, timeout: number, read: (response: Response) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      return await read(await fetchPastPageExit(this.endpoint + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": this.apiKey },
        body: JSON.stringify(body),
        signal: controller.signal,
        credentials: "include",
      }));
    } finally {
      clearTimeout(timer);
    }
  }

  async track(type: string, options?: TrackOptions): Promise<TrackResponse> {
    const event: AnalyticsEvent = {
      ...options,
      type,
      visitorId: options?.visitorId ?? this.lastVisitorId ?? undefined,
      path: maskUrl(options?.path ?? globalThis.location?.pathname) ?? undefined,
      title: options?.title ?? (typeof document !== "undefined" ? document.title : undefined),
      url: maskUrl(options?.url ?? globalThis.location?.href) ?? undefined,
      referrer: maskUrl(options?.referrer ?? globalThis.document?.referrer) ?? undefined,
      timestamp: options?.timestamp ?? Date.now(),
    };
    return this.trackBatch([event], {
      siteId: options?.siteId,
      source: options?.source ?? "sdk",
      timeout: options?.timeout,
    });
  }

  async trackBatch(events: AnalyticsEvent[], options?: TrackBatchOptions): Promise<TrackResponse> {
    const effectiveTimeout = options?.timeout ?? this.timeout;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), effectiveTimeout);

    try {
      const response = await fetch(`${this.endpoint}/v1/analytics/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": this.apiKey },
        body: JSON.stringify({
          siteId: options?.siteId,
          source: options?.source ?? "sdk",
          events,
        }),
        signal: controller.signal,
        credentials: "include",
        keepalive: true,
      });
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`FingerprintIQ analytics error (${response.status}): ${errorBody || response.statusText}`);
      }
      const result = await response.json() as { data?: { accepted?: number }; accepted?: number };
      return { accepted: result.data?.accepted ?? result.accepted ?? events.length };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private getCacheKey(): string {
    // The start is the same for every key.
    return `__fiq_cache_${this.apiKey.slice(-8)}__`;
  }

  private readCache(): IdentifyResponse | null {
    if (!this.cache) return null;
    try {
      const storage = this.cache.storage === "localStorage" ? localStorage : sessionStorage;
      const raw = storage.getItem(this.getCacheKey());
      if (!raw) return null;
      const { data, expiresAt } = JSON.parse(raw) as { data: IdentifyResponse; expiresAt: number };
      if (Date.now() > expiresAt) {
        storage.removeItem(this.getCacheKey());
        return null;
      }
      return data;
    } catch {
      return null;
    }
  }

  private writeCache(data: IdentifyResponse): void {
    if (!this.cache) return;
    try {
      const ttl = (this.cache.ttl ?? 3600) * 1000;
      const storage = this.cache.storage === "localStorage" ? localStorage : sessionStorage;
      storage.setItem(this.getCacheKey(), JSON.stringify({ data, expiresAt: Date.now() + ttl }));
    } catch {}
  }
}

export type { FingerprintIQConfig, IdentifyOptions, CacheConfig, AnalyticsEvent, TrackOptions, TrackBatchOptions, TrackResponse, IdentifyResponse, IdentityResult, RuleDecision, SentinelAgent, AgentIdentity, AgentEvidence, AgentPurpose, Verdicts, IpLocation, SybilRisk, ClientSignals, CanvasSignal, WebGLSignal, WebGPUSignal, AudioSignal, FontSignal, WebRTCSignal, NavigatorSignal, ScreenSignal, IntegritySignal, WalletSignal, MathSignal, DOMRectSignal, HeadlessSignal, SpeechSignal, IntlSignal, TimezoneSignal, CssStyleSignal, WorkerScopeSignal, ResistanceSignal, SvgSignal, CodecSignal, PlatformFeaturesSignal, UAClientHintsSignal, UAClientHintsBrand, CapabilityVectorSignal, GeometryVectorSignal, RuntimeVectorSignal, NetworkSignal, BehavioralRiskSignal, IncognitoSignal, DevToolsSignal, VirtualizationSignal } from "./types";
export { requestWalletConnection, getDiscoveredAddresses, onWalletAddress } from "./signals/wallet-connect";
