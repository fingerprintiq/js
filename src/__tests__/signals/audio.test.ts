import { afterEach, describe, expect, it, vi } from "vitest";
import { collectAudio } from "../../signals/audio";

/** The server takes this value for "audio is untouched", so it must never change. */
const SILENT = "54520d6219a14c024305e8b37aa2ebdb8f870b8120d6d5b0c313452c9fd22888";

function stubAudio(samples: (i: number) => number) {
  const node = () => ({ connect() {}, start() {}, frequency: {}, threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} });
  vi.stubGlobal("OfflineAudioContext", class {
    destination = {};
    createOscillator = node;
    createDynamicsCompressor = node;
    startRendering = async () => ({ getChannelData: () => Float32Array.from({ length: 4500 }, (_, i) => samples(i)) });
  });
}
const sound = (i: number) => (i < 264 ? 0 : Math.sin(i));

afterEach(() => vi.unstubAllGlobals());

describe("audio", () => {
  it("keeps the hash older SDKs sent, which covers only silence", async () => {
    stubAudio(sound);
    expect((await collectAudio())?.hash).toBe(SILENT);
  });

  it("tells devices apart by the part that has sound", async () => {
    stubAudio(sound);
    const one = await collectAudio();
    stubAudio((i) => sound(i) * 1.0001);
    const other = await collectAudio();
    expect(other?.hash).toBe(one?.hash);
    expect(other?.digest).not.toBe(one?.digest);
  });

  it("reports noise in samples that must be silent", async () => {
    stubAudio(sound);
    expect((await collectAudio())?.noise).toBe(false);
    stubAudio((i) => sound(i) + 1e-9);
    expect((await collectAudio())?.noise).toBe(true);
  });

  it("is missing where the browser has no audio", async () => {
    vi.stubGlobal("OfflineAudioContext", undefined);
    expect(await collectAudio()).toBeNull();
  });
});
