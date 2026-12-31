/** Configuration for the FingerprintIQ SDK */
export interface FingerprintIQConfig {
  apiKey: string;
  endpoint?: string;
  /** How long identify() may take in all, in milliseconds. Default 5000. */
  timeout?: number;
  detectWallets?: boolean;
  cache?: CacheConfig | false;
  /**
   * "storage" keeps a signed visitor token in your site's own localStorage and a
   * first-party cookie, which tells apart people whose devices look identical
   * (two iPhones). It needs consent wherever your cookies do.
   * "auto" does the same, except where a site should ask first: the EEA, the UK,
   * Switzerland, Turkey, Brazil and Quebec. Use "storage" after they agree.
   * Default "none": no identifier is stored.
   */
  persistence?: "none" | "auto" | "storage";
  /** Report open developer tools as a signal of their own. Default false. */
  detectDevTools?: boolean;
}

export interface IdentifyOptions {
  tag?: unknown;
  linkedId?: string;
  /** How long this call may take in all, in milliseconds. */
  timeout?: number;
  /**
   * Wait for every signal and send them in one request. Takes a second or more,
   * and at most half of `timeout`: what is not ready by then is sent later.
   */
  complete?: boolean;
}

export interface AnalyticsEvent {
  type: string;
  siteId?: string;
  source?: string;
  path?: string;
  title?: string;
  url?: string;
  referrer?: string;
  visitorId?: string;
  sessionId?: string;
  timestamp?: number;
  data?: Record<string, unknown>;
  properties?: Record<string, unknown>;
}

export interface TrackOptions extends Omit<AnalyticsEvent, "type"> {
  timeout?: number;
}

export interface TrackBatchOptions {
  siteId?: string;
  source?: string;
  timeout?: number;
}

export interface TrackResponse {
  accepted: number;
}

export interface CacheConfig {
  storage: "sessionStorage" | "localStorage";
  ttl?: number;
}

export interface SignalResult<T = unknown> {
  value: T;
  duration: number;
}

export interface CanvasSignal {
  /** SHA-256 of the exported PNG. Firefox writes a per-session chunk into it. */
  hash: string;
  /** SHA-256 of the pixels themselves, the same in every session. */
  pixelHash: string;
  /** Known colors came back changed: something alters canvas output on purpose. */
  noise: boolean;
  /** Same as `noise`. Older SDKs guessed it from the browser version. */
  isFarbled: boolean;
}

export interface WebGLSignal {
  renderer: string;
  vendor: string;
  isSoftwareRenderer: boolean;
  /** Range and precision of each shader number format. Phones differ here, desktops do not. */
  precision: string;
  /** SHA-256 of the extensions, limits and precision. */
  digest: string;
}

export interface WebGPUSignal {
  available: boolean;
  vendor: string;
  architecture: string;
  /** Sorted, because browsers list them in changing order. */
  features: string[];
  /** Of all limits of the graphics chip, such as the largest buffer. */
  limitsHash: string | null;
}

export interface AudioSignal {
  /** Covers only the silence before the sound starts, so it is the same on every untouched browser. */
  hash: string;
  /** SHA-256 of the samples that contain sound. */
  digest: string;
  /** Samples that must be silent are not: something adds noise to audio. */
  noise: boolean;
}

export interface FontSignal {
  detected: string[];
  count: number;
}

export interface WebRTCSignal {
  candidateCount: number;
  /** Set when time ran out, so what is missing here may only have been slow. */
  timedOut?: true;
  candidateTypes: string[];
  /** Addresses the STUN server saw. Behind a proxy they can differ from the request's. */
  publicAddresses: string[];
  /** Added by the server in place of the address: is the browser on the network the request came from? */
  publicNetwork?: "same" | "elsewhere";
  /** With "elsewhere": the browser itself is at a hosting company. */
  publicNetworkIsHosting?: boolean;
}

export interface NavigatorSignal {
  hardwareConcurrency: number;
  deviceMemory: number | null;
  maxTouchPoints: number;
  languages: string[];
  platform: string;
}

export interface ScreenSignal {
  width: number;
  height: number;
  availWidth: number;
  availHeight: number;
  availLeft: number;
  availTop: number;
  colorDepth: number;
  pixelRatio: number;
  /** Screen size that page zoom and rotation do not change, such as "982x1512". */
  panel: string;
}

export interface IntegritySignal {
  tamperedApis: string[];
  workerMismatch: boolean;
  lieScore: number;
}

export interface WalletSignal {
  detected: string[];
  count: number;
  evmProviders: string[];
  solanaProviders: string[];
  multipleWallets: boolean;
}

export interface MathSignal {
  hash: string;
}

export interface DOMRectSignal {
  hash: string;
}

export interface HeadlessSignal {
  isHeadless: boolean;
  markers: string[];
}

export interface SpeechSignal {
  voiceCount: number;
  remoteVoiceCount: number;
  defaultVoice: string | null;
  /** All voices, once the browser has stopped adding to the list. */
  hash: string;
  /** Voices installed on the device. Remote ones come and go with the network. */
  localDigest: string;
}

export interface IntlSignal {
  locales: string[];
  hash: string;
}

export interface TimezoneSignal {
  reported: string;
  /** The clock runs on another offset than the reported zone has today. */
  isSpoofed: boolean;
}

export interface CssStyleSignal {
  propertyCount: number;
  systemColorHash: string;
  systemFontHash: string;
  hash: string;
}

export interface WorkerScopeSignal {
  /** What a worker says about the device that the page contradicts. */
  mismatches: string[];
  /** The worker's own value for each mismatch, and nothing else. */
  workerNavigator: Record<string, string>;
}

export interface ResistanceSignal {
  /** "brave", "tor", "firefox-rfp" or null. */
  browser: string | null;
  /** Firefox returns random colours, but its clock is not slowed down as in "firefox-rfp". */
  randomCanvas?: boolean;
}

export interface SvgSignal {
  hash: string;
}

export interface CodecSignal {
  hash: string;
}

export interface PlatformFeaturesSignal {
  hash: string;
}

export interface SettingsSignal {
  /** Safari: the text size of the system in pixels. Chrome: its scale, where 1 is normal. */
  textSize: number | null;
  /** The browser's own size for text and for code, in pixels. */
  fontSizes: Array<number | null>;
  /** Media queries that match, such as "prefers-reduced-motion: reduce". */
  accessibility: string[];
  display: string[];
  input: string[];
  isDark: boolean;
  /** 0 where they lie on top of the page. On a Mac that depends on the mouse. */
  scrollbarWidth: number;
  /** The characters on nine keys. Only Chromium on a computer tells. */
  keyboard: string | null;
}

export interface UAClientHintsBrand {
  brand: string;
  version: string;
}

export interface UAClientHintsSignal {
  available: boolean;
  mobile: boolean | null;
  platform: string | null;
  architecture: string | null;
  bitness: string | null;
  model: string | null;
  platformVersion: string | null;
  wow64: boolean | null;
  formFactors: string[];
  brands: UAClientHintsBrand[];
  fullVersionList: UAClientHintsBrand[];
  hash: string | null;
}

export interface CapabilityVectorSignal {
  suspiciousFlags: string[];
  hash: string;
}

export interface GeometryVectorSignal {
  window: {
    innerWidth: number;
    innerHeight: number;
    outerWidth: number;
    outerHeight: number;
  };
  /** Sizes no real window has. */
  suspiciousFlags: string[];
}

export interface RuntimeVectorSignal {
  suspiciousFlags: string[];
}

export interface NetworkSignal {
  /** Time to open the connection to our API, TLS included. 0 when it was open already. */
  connectMs: number;
  tlsMs: number;
  /** From the first request byte to the first response byte. */
  requestMs: number;
}

export interface BehavioralRiskSignal {
  elapsedMs: number;
  totalEventCount: number;
  pointerMoveCount: number;
  pointerDistancePx: number;
  pointerDirectionChanges: number;
  pointerStraightness: number | null;
  clickCount: number;
  /** Mouse button down and up within 5 ms. */
  shortClickCount: number;
  /** Mouse clicks more than 100 px from the last one with fewer than 3 moves between. */
  jumpClickCount: number;
  /** Mouse buttons that went down with pressure 0. A real mouse gives 0.5. */
  weightlessClickCount: number;
  scrollEventCount: number;
  keyEventCount: number;
  /** Key down and up within 3 ms. */
  shortKeyCount: number;
  inputEventCount: number;
  /** Single characters that arrived with no key press. */
  keylessInputCount: number;
  meanPointerIntervalMs: number | null;
  meanKeyIntervalMs: number | null;
  classification: "insufficient_data" | "low_interaction" | "human_like" | "synthetic_like";
  riskScore: number;
  reasons: string[];
}

export interface IncognitoSignal {
  isPrivate: boolean;
  method: string | null;
}

export interface DevToolsSignal {
  isOpen: boolean;
  indicators: string[];
}

export interface VirtualizationSignal {
  vmDetected: boolean;
  emulatorDetected: boolean;
  indicators: string[];
  confidence: "low" | "medium" | "high";
}

export interface ClientSignals {
  canvas: SignalResult<CanvasSignal> | null;
  webgl: SignalResult<WebGLSignal> | null;
  webgpu: SignalResult<WebGPUSignal> | null;
  audio: SignalResult<AudioSignal> | null;
  fonts: SignalResult<FontSignal> | null;
  webrtc: SignalResult<WebRTCSignal> | null;
  navigator: SignalResult<NavigatorSignal> | null;
  screen: SignalResult<ScreenSignal> | null;
  integrity: SignalResult<IntegritySignal> | null;
  wallets: SignalResult<WalletSignal> | null;
  math: SignalResult<MathSignal> | null;
  domRect: SignalResult<DOMRectSignal> | null;
  svg: SignalResult<SvgSignal> | null;
  headless: SignalResult<HeadlessSignal> | null;
  speech: SignalResult<SpeechSignal> | null;
  intl: SignalResult<IntlSignal> | null;
  timezone: SignalResult<TimezoneSignal> | null;
  cssStyle: SignalResult<CssStyleSignal> | null;
  workerScope: SignalResult<WorkerScopeSignal> | null;
  resistance: SignalResult<ResistanceSignal> | null;
  codec: SignalResult<CodecSignal> | null;
  platformFeatures: SignalResult<PlatformFeaturesSignal> | null;
  settings: SignalResult<SettingsSignal> | null;
  uaClientHints: SignalResult<UAClientHintsSignal> | null;
  capabilityVector: SignalResult<CapabilityVectorSignal> | null;
  geometryVector: SignalResult<GeometryVectorSignal> | null;
  runtimeVector: SignalResult<RuntimeVectorSignal> | null;
  behavioralRisk: SignalResult<BehavioralRiskSignal> | null;
  incognito: SignalResult<IncognitoSignal> | null;
  devTools: SignalResult<DevToolsSignal> | null;
  virtualization: SignalResult<VirtualizationSignal> | null;
  network: SignalResult<NetworkSignal> | null;
}

/** Versions before 0.7 still send this. */
export interface ClientSignals {
  sensorCapabilities?: SignalResult<{ digest: string }> | null;
}

export interface Verdicts {
  bot: {
    result: boolean;
    probability: number;
    /** What sort of bot, when `result` is true. */
    kind?: "crawler" | "automation" | "spoofed_device" | "unknown" | null;
    /** Operator or tool, such as "Meta" or "Playwright", when known. */
    name?: string | null;
  };
  /** `origin` is where the clock says the visitor is, when `result` is true. */
  vpn: { result: boolean; confidence: number; origin?: { timezone: string; country: string | null } };
  tor: { result: boolean };
  proxy: { result: boolean };
  /** iCloud Private Relay. Not counted as a VPN. Missing in responses from before December 2026. */
  relay?: { result: boolean };
  incognito: { result: boolean };
  tampering: { result: boolean; anomalyScore: number };
  headless: { result: boolean };
  virtualMachine: { result: boolean };
  devtools: { result: boolean };
  privacyBrowser: { result: boolean; name: string | null };
  highActivity: { result: boolean };
  ipBlocklist: { result: boolean };
  /** Only for visits from an iOS or Android app. */
  app?: { emulator: boolean; rooted: boolean; hooked: boolean; debugger: boolean };
  velocity?: {
    distinctIp: { "5m": number; "1h": number; "24h": number };
    distinctCountry: { "5m": number; "1h": number; "24h": number };
    events: { "5m": number; "1h": number; "24h": number };
    /** Visitors who came from this IP address, this one included. Mobile networks and companies share one. */
    visitorsOnIp?: { "5m": number; "1h": number; "24h": number } | null;
  };
}

export interface IpLocation {
  country: string;
  city: string;
  region: string;
  latitude: number;
  longitude: number;
}

export interface SybilRisk {
  score: number;
  level: string;
  reasons: string[];
}

export interface IdentityResult {
  /** How the visitor was recognised. */
  method: "token" | "exact" | "fuzzy" | "new";
  /** How sure we are that `visitorId` is the right one, 0 to 1. */
  confidence: number;
  /** Many devices look like this one, so treat a match as a hint. */
  lowEntropy: boolean;
  /** Visitors on an indistinguishable device that were kept separate. */
  relatedVisitors?: string[];
  /** The same visitors, most likely first, with the chance that it was them. */
  likelyVisitors?: Array<{ visitorId: string; probability: number }>;
}

export interface RuleDecision {
  /** Strictest action among your matching rules. Enforce it on your server. */
  action: "allow" | "flag" | "challenge" | "block";
  ruleId: string;
  ruleName: string;
  reasons: string[];
}

export type AgentPurpose = "training" | "search" | "user_action" | "preview" | "seo" | "ads" | "framework" | "sdk" | "cli";

/**
 * - signed: a valid signature from the agent's operator.
 * - ip_verified: the operator publishes the caller's address for this agent.
 * - declared: only the request says so.
 * - contradicted: a signature or the operator's own address list disproves it.
 */
export type AgentIdentity = "signed" | "ip_verified" | "declared" | "contradicted";

export interface AgentEvidence {
  /** The known agent that the user agent names. */
  userAgent: string | null;
  signature: {
    result: "verified" | "invalid" | "unverified";
    /** Host that publishes the key. */
    signatureAgent: string | null;
    tag: string | null;
    nonce: "first_use" | "reused" | "not_checked" | "none";
  } | null;
  /** Null when the operator publishes no list, or the caller's address is not known. */
  ip: { result: "match" | "no_match" | "ruled_out" | "unavailable"; source: string } | null;
}

export interface SentinelAgent {
  name: string;
  operator: string;
  /** Null for a signed agent we have no record of. */
  purpose: AgentPurpose | null;
  /** True only with proof. A user agent alone is never proof. */
  verified: boolean;
  verification: "signature" | "ip_range" | null;
  /** A signature or the operator's own address list disproves the claim. */
  contradicted: boolean;
  /** Why the agent is not verified. Null when it is. */
  reason: string | null;
  /** The answer in one word. */
  identity?: AgentIdentity;
  /** `identity` and `reason` in one plain sentence. */
  summary?: string;
  /** What was checked, and what each check said. */
  evidence?: AgentEvidence;
}

/**
 * With "Only the IDs" on your key, just `requestId`, `visitorId`, `timestamp` and the
 * tokens arrive in the browser. Read the rest on your server.
 */
export interface IdentifyResponse {
  requestId: string;
  visitorId: string;
  identity?: IdentityResult;
  /** Only with `persistence`. The SDK stores it for you. */
  visitorToken?: string;
  /** How complete the collected signals are. For match quality see `identity.confidence`. */
  confidence: number;
  botProbability: number;
  suspectScore: number;
  /** The points behind `suspectScore`, such as `{ vpn: 10, datacenter: 15 }`. */
  suspectReasons?: Record<string, number>;
  visitCount: number;
  firstSeenAt: number;
  lastSeenAt: number | null;
  riskFactors: string[];
  /** What your dashboard rules decided. Null when none matched. */
  decision?: RuleDecision | null;
  /** The AI agent or crawler behind the visit, and how sure that is. Null for people. */
  agent?: SentinelAgent | null;
  verdicts: Verdicts;
  ip: string;
  ipLocation: IpLocation;
  sybilRisk?: SybilRisk;
  web3?: {
    walletsDetected: string[];
    connectedWallets: unknown[];
    sybilAnalysis: unknown;
  };
  timestamp: number;
  cacheHit?: boolean;
  /** Base64-encoded AES-256-GCM encrypted payload containing full event data. Only present when a sealed key is active. Decrypt server-side with @fingerprintiq/server. */
  sealedResult?: string;
}

export interface IdentifyPayload {
  signals: Partial<ClientSignals>;
  /** The version of this SDK. */
  sdk: string;
  /** Signals that follow in a second request, if the server asks for them. */
  pending?: string[];
  timestamp: number;
  url: string;
  referrer: string;
  walletAddresses?: string[];
  tag?: unknown;
  linkedId?: string;
  persistence?: boolean | "auto";
  visitorToken?: string;
}

export interface WalletConnection {
  address: string;
  chain: "evm" | "solana";
  provider: string;
  method: "pre-connected" | "listener" | "manual";
}
