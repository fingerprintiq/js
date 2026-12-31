import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Drawing takes the longest in a real browser, so the first request goes when it is done. A test says when that is. */
let drawn: Promise<void>;
vi.mock("../signals/canvas", () => ({ collectCanvas: () => drawn.then(() => ({ hash: "c" })) }));
/** Resolves when both early signals have been read. */
let bothRead: Promise<void>;
let read: () => void;
const report = <Result>(collect: () => Promise<Result>) => () => collect().finally(() => read());
vi.mock("../signals/speech", async (load) => ({ collectSpeech: report((await load<typeof import("../signals/speech")>()).collectSpeech) }));
vi.mock("../signals/webgpu", async (load) => ({ collectWebGPU: report((await load<typeof import("../signals/webgpu")>()).collectWebGPU) }));

const voice = { name: "Samantha", lang: "en-US", localService: true, default: true } as SpeechSynthesisVoice;
let voices: SpeechSynthesisVoice[] = [];
let hasAdapter = true;

/** `collect.ts` remembers what it read, so each test loads it again. */
async function first() {
  const { collectFast, missingFrom } = await import("../collect");
  const signals = await collectFast({ detectWallets: false });
  return { signals, pending: missingFrom(signals) };
}

beforeEach(() => {
  vi.resetModules();
  voices = [];
  hasAdapter = true;
  drawn = Promise.resolve();
  let left = 2;
  bothRead = new Promise((resolve) => { read = () => { if (--left === 0) resolve(); }; });
  const speech = new EventTarget();
  vi.stubGlobal("speechSynthesis", Object.assign(speech, { getVoices: () => {
    if (!voices.length) queueMicrotask(() => { voices = [voice]; speech.dispatchEvent(new Event("voiceschanged")); });
    return voices;
  } }));
  Object.defineProperty(navigator, "gpu", { configurable: true, value: {
    requestAdapter: () => new Promise((resolve) => { if (hasAdapter) resolve({ features: new Set(["shader-f16", "float32-blendable"]) }); }),
  } });
});
afterEach(() => { vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, "gpu"); });

it("sends voices and graphics features of Safari with the first request", async () => {
  vi.stubGlobal("GestureEvent", class {});
  // One turn more, for what was read to be stored.
  drawn = bothRead.then(() => new Promise((resolve) => setTimeout(resolve)));
  const { signals, pending } = await first();
  expect(signals.webgpu?.value.features).toEqual(["float32-blendable", "shader-f16"]);
  expect(signals.speech?.value.voiceCount).toBe(1);
  expect(pending).not.toContain("speech");
  expect(pending).toContain("fonts");
});

it("does not wait for them", async () => {
  vi.stubGlobal("GestureEvent", class {});
  hasAdapter = false;
  const { signals, pending } = await first();
  expect(signals).not.toHaveProperty("webgpu");
  expect(pending).toContain("webgpu");
});

it("leaves them for later in other browsers", async () => {
  expect((await first()).pending).toEqual(expect.arrayContaining(["webgpu", "speech"]));
});
