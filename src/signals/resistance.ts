import type { ResistanceSignal } from "../types";
import { sleep } from "../schedule";
import { alteredPixels } from "./canvas";

/** Firefox's fingerprinting protection moves the clock in steps of 1/60 s or 100 ms. Other clocks land between them. */
const CLOCK_STEP_MS = 1000 / 60;

async function clockIsCoarse(): Promise<boolean> {
  for (let i = 0; i < 5; i++) {
    const steps = performance.now() / CLOCK_STEP_MS;
    if (Math.abs(steps - Math.round(steps)) > 0.01) return false;
    await sleep(7);
  }
  return true;
}

export async function collectResistance(): Promise<ResistanceSignal> {
  const { brave } = navigator as Navigator & { brave?: { isBrave: () => Promise<boolean> } };
  if (await brave?.isBrave()) return { browser: "brave" };
  // It also hands out random canvas pixels. Noise alone is not enough: extensions add it too.
  const { altered, random, unstable } = navigator.userAgent.includes("Firefox/") ? alteredPixels() : { altered: 0, random: 0, unstable: false };
  if (altered > 200 && (await clockIsCoarse())) {
    // Tor Browser switches WebRTC off as well.
    return { browser: typeof RTCPeerConnection === "undefined" ? "tor" : "firefox-rfp" };
  }
  // Firefox does not make colours random without the slow clock, unless someone set it up by hand. Extensions that paint all pixels alike are stable.
  return random > 200 && unstable ? { browser: null, randomCanvas: true } : { browser: null };
}
