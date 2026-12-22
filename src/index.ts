import type { FingerprintIQConfig, IdentifyResponse, IdentifyPayload, IdentifyOptions, CacheConfig, AnalyticsEvent, TrackBatchOptions, TrackOptions, TrackResponse } from "./types";
import { collectAllSignals } from "./collect";
import { clearVisitorToken, readVisitorToken, writeVisitorToken } from "./visitor-token";
import { primeBehaviorTracking } from "./signals/behaviorTracker";
import { initWalletListener, getDiscoveredAddresses, onWalletAddress } from "./signals/wallet-connect";

const DEFAULT_ENDPOINT = "https://fingerprintiq.com";
const DEFAULT_TIMEOUT = 5_000;
const CH_BOOTSTRAP_KEY = "__fiq_ua_ch_bootstrapped__";
const WALLET_LINK_DEBOUNCE_MS = 300;

/**
 * Identify calls on the wire, per project. Two at once from a browser we have
 * never seen would each be given a new visitor ID (React StrictMode mounts
 * twice; so do two components using the hook), so identical calls share one
 * request and different ones wait their turn.
 */
const inFlight = new Map<string, { options: string; response: Promise<IdentifyResponse> }>();

/** Browsers allow 64 KB of unfinished keepalive bodies per page, shared by all scripts. */
const MAX_KEEPALIVE_BYTES = 60 * 1024;
/** A browser that refuses keepalive does so at once, before it sends anything. */
const REFUSAL_WINDOW_MS = 50;
/** Leaving the page also looks like a refusal. By now the page is gone, or `pagehide` has fired. */
const LEAVING_CHECK_MS = 100;

/**
 * fetch that the browser finishes even if the visitor leaves the page. Falls
 * back to a normal request when the browser refuses keepalive, for example
 * because other scripts used up the limit. A later failure is not retried: the
 * visit may have arrived, and would count twice.
 */
async function fetchPastPageExit(url: string, init: RequestInit & { body: string }): Promise<Response> {
  if (new TextEncoder().encode(init.body).length > MAX_KEEPALIVE_BYTES) return fetch(url, init);
  const started = Date.now();
  let leaving = false;
  const onLeave = () => { leaving = true; };
  globalThis.addEventListener?.("pagehide", onLeave);
  try {
    return await fetch(url, { ...init, keepalive: true });
  } catch (error) {
    if (Date.now() - started > REFUSAL_WINDOW_MS) throw error;
    await new Promise((resolve) => setTimeout(resolve, LEAVING_CHECK_MS));
    if (leaving || init.signal?.aborted) throw error;
    return await fetch(url, init);
  } finally {
    globalThis.removeEventListener?.("pagehide", onLeave);
  }
}

export default class FingerprintIQ {
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly timeout: number;
  private readonly detectWallets: boolean;
  private readonly cache: CacheConfig | false;
  private readonly persistence: "none" | "storage";
  private readonly detectDevTools: boolean;

  // Tracks the visitorId returned from the most recent identify() call.
  // Wallet-link auto-sync only runs once we have a visitor to attach to.
  private lastVisitorId: string | null = null;
  private walletLinkPending = new Set<string>();
  private walletLinkTimer: ReturnType<typeof setTimeout> | null = null;
  private walletAutoLinkUnsub: (() => void) | null = null;
  private clientHintsBootstrapped = false;
  private clientHintsBootstrapPromise: Promise<void> | null = null;

  constructor(config: FingerprintIQConfig) {
    if (!config.apiKey) throw new Error("apiKey is required");
    this.apiKey = config.apiKey;
    this.endpoint = (config.endpoint ?? DEFAULT_ENDPOINT).replace(/\/$/, "");
    this.timeout = config.timeout ?? DEFAULT_TIMEOUT;
    this.detectWallets = config.detectWallets ?? true;
    this.cache = config.cache ?? false;
    this.persistence = config.persistence ?? "none";
    this.detectDevTools = config.detectDevTools ?? false;
    primeBehaviorTracking();
    if (this.detectWallets) {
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

  private async ensureClientHintsBootstrapped(): Promise<void> {
    if (typeof navigator === "undefined") return;
    if (this.clientHintsBootstrapped) return;
    if (this.clientHintsBootstrapPromise) return this.clientHintsBootstrapPromise;

    const nav = navigator as Navigator & { userAgentData?: unknown };
    if (!nav.userAgentData) return;

    try {
      if (
        typeof sessionStorage !== "undefined" &&
        sessionStorage.getItem(CH_BOOTSTRAP_KEY) === "1"
      ) {
        this.clientHintsBootstrapped = true;
        return;
      }
    } catch {
      // Ignore storage failures and continue.
    }

    this.clientHintsBootstrapPromise = (async () => {
      try {
        await fetch(`${this.endpoint}/v1/bootstrap`, {
          method: "GET",
          credentials: "include",
          keepalive: true,
        });
        this.clientHintsBootstrapped = true;
        try {
          if (typeof sessionStorage !== "undefined") {
            sessionStorage.setItem(CH_BOOTSTRAP_KEY, "1");
          }
        } catch {
          // Ignore storage failures; the optimization is best-effort.
        }
      } catch {
        // Best-effort bootstrap only.
      } finally {
        this.clientHintsBootstrapPromise = null;
      }
    })();

    return this.clientHintsBootstrapPromise;
  }

  async identify(options?: IdentifyOptions): Promise<IdentifyResponse> {
    if (this.cache) {
      const cached = this.readCache();
      if (cached) return { ...cached, cacheHit: true };
    }

    const lane = `${this.endpoint}|${this.apiKey}`;
    const key = JSON.stringify([options?.tag, options?.linkedId, this.persistence]);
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
  }

  private remember(result: IdentifyResponse): void {
    if (!result?.visitorId) return;
    this.lastVisitorId = result.visitorId;
    // Addresses that arrived while identify() was running can be sent now.
    if (this.walletLinkPending.size > 0) this.scheduleWalletLink();
  }

  private async requestIdentify(options?: IdentifyOptions): Promise<IdentifyResponse> {
    void this.ensureClientHintsBootstrapped();

    const signals = await collectAllSignals({
      detectWallets: this.detectWallets,
      detectDevTools: this.detectDevTools,
    });
    const payload: IdentifyPayload = {
      signals, timestamp: Date.now(),
      url: typeof location !== "undefined" ? location.href : "",
      referrer: typeof document !== "undefined" ? document.referrer : "",
    };

    const walletAddrs = getDiscoveredAddresses();
    if (walletAddrs.length > 0) {
      payload.walletAddresses = walletAddrs;
    }

    if (options?.tag !== undefined) payload.tag = options.tag;
    if (options?.linkedId !== undefined) payload.linkedId = options.linkedId;
    if (this.persistence === "storage") {
      payload.persistence = true;
      const token = readVisitorToken(this.apiKey);
      if (token) payload.visitorToken = token;
    }

    const effectiveTimeout = options?.timeout ?? this.timeout;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), effectiveTimeout);

    try {
      const response = await fetchPastPageExit(`${this.endpoint}/v1/identify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": this.apiKey },
        body: JSON.stringify(payload),
        signal: controller.signal,
        credentials: "include",
      });
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`FingerprintIQ API error (${response.status}): ${errorBody || response.statusText}`);
      }
      const result = (await response.json()) as IdentifyResponse;
      if (this.cache) this.writeCache(result);
      if (this.persistence === "storage" && result.visitorToken) {
        writeVisitorToken(this.apiKey, result.visitorToken);
      }
      this.remember(result);
      return result;
    } finally { clearTimeout(timeoutId); }
  }

  async track(type: string, options?: TrackOptions): Promise<TrackResponse> {
    const event: AnalyticsEvent = {
      ...options,
      type,
      visitorId: options?.visitorId ?? this.lastVisitorId ?? undefined,
      path: options?.path ?? (typeof location !== "undefined" ? location.pathname : undefined),
      title: options?.title ?? (typeof document !== "undefined" ? document.title : undefined),
      url: options?.url ?? (typeof location !== "undefined" ? location.href : undefined),
      referrer: options?.referrer ?? (typeof document !== "undefined" ? document.referrer : undefined),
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
    return `__fiq_cache_${this.apiKey.slice(0, 8)}__`;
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

export type { FingerprintIQConfig, IdentifyOptions, CacheConfig, AnalyticsEvent, TrackOptions, TrackBatchOptions, TrackResponse, IdentifyResponse, IdentityResult, RuleDecision, Verdicts, IpLocation, SybilRisk, ClientSignals, CanvasSignal, WebGLSignal, WebGPUSignal, AudioSignal, FontSignal, WebRTCSignal, WasmTimingSignal, NavigatorSignal, MediaSignal, ScreenSignal, IntegritySignal, WalletSignal, StorageSignal, MathSignal, DOMRectSignal, HeadlessSignal, SpeechSignal, IntlSignal, TimezoneSignal, CssStyleSignal, CssFeatureSignal, ErrorSignal, WorkerScopeSignal, ResistanceSignal, SvgSignal, WindowFeaturesSignal, HtmlElementSignal, CodecSignal, StatusSignal, PlatformFeaturesSignal, UAClientHintsSignal, UAClientHintsBrand, CapabilityVectorSignal, GeometryVectorSignal, RuntimeVectorSignal, SensorCapabilitiesSignal, BehavioralRiskSignal, RootedSignal, FrameDepthSignal } from "./types";
export { requestWalletConnection, getDiscoveredAddresses, onWalletAddress } from "./signals/wallet-connect";
