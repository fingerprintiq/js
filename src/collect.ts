import type { ClientSignals, SignalResult } from "./types";
import { withFrame, type FrameWindow } from "./frame";
import { breathe, sleep } from "./schedule";
import { collectAudio } from "./signals/audio";
import { ENOUGH_BEHAVIOR_MS, trackBehavior } from "./signals/behavior";
import { collectCanvas } from "./signals/canvas";
import { collectCapabilityVector } from "./signals/capabilityVector";
import { collectCodecs } from "./signals/codecs";
import { collectCssStyle } from "./signals/cssStyle";
import { collectDOMRect } from "./signals/domrect";
import { collectFonts } from "./signals/fonts";
import { collectGeometryVector } from "./signals/geometryVector";
import { checkChromeParts, findMarkers } from "./signals/headless";
import { collectIncognito } from "./signals/incognito";
import { collectIntegrity } from "./signals/integrity";
import { collectIntl } from "./signals/intl";
import { collectMath } from "./signals/math";
import { collectNavigator } from "./signals/navigator";
import { collectPlatformFeatures } from "./signals/platformFeatures";
import { collectResistance } from "./signals/resistance";
import { collectRuntimeVector } from "./signals/runtimeVector";
import { collectScreen } from "./signals/screen";
import { collectSettings } from "./signals/settings";
import { collectSpeech } from "./signals/speech";
import { collectSvg } from "./signals/svg";
import { collectTimezone } from "./signals/timezone";
import { collectUaClientHints } from "./signals/uaClientHints";
import { collectVirtualization } from "./signals/virtualization";
import { collectWallets } from "./signals/wallets";
import { collectWebGL } from "./signals/webgl";
import { collectWebGPU } from "./signals/webgpu";
import { collectWebRTC } from "./signals/webrtc";
import { collectWorkerScope } from "./signals/workerScope";

export type SignalName = keyof ClientSignals;
export type Signals = Partial<ClientSignals>;
type Pause = () => Promise<void>;

export interface CollectOptions {
  detectWallets: boolean;
  detectDevTools?: boolean;
}

const LIMIT_MS = 1500;
/** These wait for the page, or for a voice list that takes a few seconds to fill. */
const PATIENT = new Set(["fonts", "intl", "speech"]);
const PATIENT_LIMIT_MS = 5000;

/** The first request does not wait for them. */
const SLOW: { [Name in SignalName]?: (pause: Pause) => unknown } = {
  webgpu: collectWebGPU,
  incognito: collectIncognito,
  webrtc: collectWebRTC,
  speech: collectSpeech,
  fonts: collectFonts,
  codec: collectCodecs,
  intl: collectIntl,
};

/**
 * An iPhone tells little that the next one does not. These two set half of the
 * lookalikes apart and never change, so Safari starts on them at once. They go
 * with the first request when they are ready by then, and later when not.
 */
const HEAD_START = ["webgpu", "speech"] as const;
const isSafari = () => "GestureEvent" in window;

/** What costs time and cannot change while the page is open is read once. */
const known: Signals = {};
const started = new Map<SignalName, Promise<void>>();

async function timed(collect: () => unknown, limitMs = LIMIT_MS): Promise<SignalResult<any> | null> {
  const start = performance.now();
  try {
    const value = await Promise.race([collect(), sleep(limitMs)]);
    return value == null ? null : { value, duration: Math.round((performance.now() - start) * 10) / 10 };
  } catch {
    return null;
  }
}

function readOnce(name: SignalName, collect: () => unknown, limitMs?: number): Promise<void> {
  let reading = started.get(name);
  if (!reading) {
    reading = timed(collect, limitMs).then((result) => { known[name] = result; });
    started.set(name, reading);
  }
  return reading;
}

const seenMarkers = new Set<string>();

/**
 * Drivers and agents leave traces while they work and may remove them after, so
 * we look again for the second request and keep what we saw before.
 */
function readAutomation(frame: FrameWindow, options: CollectOptions): Signals {
  const now = findMarkers(frame);
  now.forEach((marker) => seenMarkers.add(marker));
  const headless = { value: { isHeadless: seenMarkers.size >= 2, markers: [...seenMarkers] }, duration: 0 };
  if (!options.detectDevTools) return { headless };
  const indicators = now.filter((marker) => marker === "cdp_attached");
  return { headless, devTools: { value: { isOpen: indicators.length > 0, indicators }, duration: 0 } };
}

const readBehavior = () => trackBehavior().snapshot();

/** What decides who the visitor is and whether a tool drives the browser, in tasks too short to notice. */
export async function collectFast(options: CollectOptions): Promise<Signals> {
  const fresh: Signals = {};
  const readings: Promise<void>[] = [];
  const once = (name: SignalName, collect: () => unknown) => readings.push(readOnce(name, collect));
  const now = (name: SignalName, collect: () => unknown) =>
    readings.push(timed(collect).then((result) => { fresh[name] = result; }));
  const graphics = async () => {
    await started.get("webgl");
    return known.webgl?.value ?? null;
  };

  // These work on other threads, so they get a head start.
  if (isSafari()) for (const name of HEAD_START) void readSlow(name);
  once("workerScope", () => collectWorkerScope(graphics));
  once("uaClientHints", collectUaClientHints);
  checkChromeParts();
  // The search takes a second, but whether there is anything to search with shows at once. Many bots leave before the second request.
  if (typeof RTCPeerConnection === "undefined") known.webrtc = null;
  let othersDone = () => {};
  const others = new Promise<void>((resolve) => { othersDone = resolve; });
  once("canvas", () => collectCanvas(others));
  await breathe();
  once("audio", collectAudio);
  await breathe();
  once("webgl", collectWebGL);
  // Without graphics, whether WebRTC fails too says a lot, so start on it now. Never wait for it: 0.9.0 did, for up to
  // 0.3 seconds, and lost 7 in 10 visits of bots without graphics, because they were gone before the first request.
  void started.get("webgl")!.then(() => { if (known.webgl === null) void readOnce("webrtc", collectWebRTC); });
  await breathe();
  once("resistance", collectResistance);
  once("math", collectMath);
  once("platformFeatures", collectPlatformFeatures);
  await breathe();
  withFrame((frame) => {
    once("cssStyle", () => collectCssStyle(frame));
    once("domRect", () => collectDOMRect(frame.document));
    once("svg", () => collectSvg(frame.document));
    now("settings", () => collectSettings(frame));
    now("integrity", () => collectIntegrity(frame));
    Object.assign(fresh, readAutomation(frame, options));
  });
  await breathe();
  once("virtualization", async () => collectVirtualization(await graphics()));
  now("capabilityVector", collectCapabilityVector);
  now("geometryVector", collectGeometryVector);
  now("runtimeVector", collectRuntimeVector);
  now("navigator", collectNavigator);
  now("screen", collectScreen);
  now("timezone", collectTimezone);
  if (options.detectWallets) now("wallets", collectWallets);
  if (trackBehavior().elapsedMs >= ENOUGH_BEHAVIOR_MS) now("behavioralRisk", readBehavior);
  await breathe();
  othersDone();

  await Promise.all(readings);
  if (fresh.integrity) fresh.integrity.value.workerMismatch = Boolean(known.workerScope?.value.mismatches.length);
  return { ...known, ...fresh };
}

/** The slow signals that `signals` does not hold yet. */
export function missingFrom(signals: Signals): SignalName[] {
  return ([...Object.keys(SLOW), "behavioralRisk"] as SignalName[]).filter((name) => !(name in signals));
}

const readSlow = (name: SignalName, pause: Pause = breathe) => readOnce(name, () => SLOW[name]!(pause), PATIENT.has(name) ? PATIENT_LIMIT_MS : LIMIT_MS);

/** Read the slow signals. `pause` runs before each task. After `signal` aborts, what has started ends and nothing else starts. */
export async function collectSlow(pause: Pause, signal?: AbortSignal): Promise<void> {
  const readings: Promise<void>[] = [];
  for (const name of Object.keys(SLOW) as SignalName[]) {
    await pause();
    if (signal?.aborted) return;
    readings.push(readSlow(name, pause));
  }
  await Promise.all(readings);
}

/** Those of `names` that are ready, and a second look for automation. Synchronous, because the page may be closing. */
export function collectLate(names: SignalName[], options: CollectOptions): Signals {
  const late: Signals = Object.fromEntries(names.filter((name) => name in known).map((name) => [name, known[name]]));
  if (names.includes("behavioralRisk")) late.behavioralRisk = { value: readBehavior(), duration: 0 };
  return { ...late, ...withFrame((frame) => readAutomation(frame, options)) };
}
