import type { SpeechSignal } from "../types";
import { sha256 } from "../hash";

/** Chrome adds voices in several rounds, up to a few seconds after the first. Safari has them all at once. */
const QUIET_MS = 1000;

/** Resolves once the list has stopped growing. */
function settledVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const restart = () => {
      clearTimeout(timer);
      const allThere = "GestureEvent" in window && speechSynthesis.getVoices().length > 0;
      timer = setTimeout(() => {
        speechSynthesis.removeEventListener?.("voiceschanged", restart);
        resolve(speechSynthesis.getVoices());
      }, allThere ? 0 : QUIET_MS);
    };
    speechSynthesis.addEventListener?.("voiceschanged", restart);
    speechSynthesis.getVoices(); // starts loading them
    restart();
  });
}

const hashVoices = (voices: SpeechSynthesisVoice[]) =>
  sha256(voices.map((v) => `${v.name}:${v.lang}:${v.localService}`).sort().join("|"));

export async function collectSpeech(): Promise<SpeechSignal | null> {
  if (typeof speechSynthesis === "undefined") return null;
  const voices = await settledVoices();
  if (voices.length === 0) return null;
  const local = voices.filter((voice) => voice.localService);
  return {
    voiceCount: voices.length,
    remoteVoiceCount: voices.length - local.length,
    defaultVoice: voices.find((voice) => voice.default)?.name ?? null,
    hash: await hashVoices(voices),
    localDigest: await hashVoices(local),
  };
}
