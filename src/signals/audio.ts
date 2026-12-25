import type { AudioSignal } from "../types";
import { sha256 } from "../hash";

/** The compressor looks ahead, so its first 264 samples are silent in every browser. */
const SILENT_SAMPLES = 100;

export async function collectAudio(): Promise<AudioSignal | null> {
  const Context =
    globalThis.OfflineAudioContext ??
    (globalThis as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Context) return null;

  const ctx = new Context(1, 4500, 44100);
  const oscillator = ctx.createOscillator();
  oscillator.type = "triangle";
  oscillator.frequency.value = 10000;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -50;
  compressor.knee.value = 40;
  compressor.ratio.value = 12;
  compressor.attack.value = 0;
  compressor.release.value = 0.25;
  oscillator.connect(compressor);
  compressor.connect(ctx.destination);
  oscillator.start(0);

  const samples = (await ctx.startRendering()).getChannelData(0);
  const silence = Array.from(samples.subarray(0, SILENT_SAMPLES));
  const sound = samples.slice(SILENT_SAMPLES);
  const [hash, digest] = await Promise.all([
    sha256(silence.map((v) => v.toFixed(6)).join(",")),
    sha256(new Uint8Array(sound.buffer)),
  ]);
  return { hash, digest, noise: silence.some((v) => v !== 0) };
}
