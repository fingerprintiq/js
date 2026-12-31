import type { SettingsSignal } from "../types";
import type { FrameWindow } from "../frame";
import { sha256 } from "../hash";

// Not transparency, which Windows switches off to save the battery.
const ACCESSIBILITY = [
  "prefers-reduced-motion: reduce", "prefers-contrast: more", "prefers-contrast: less", "forced-colors: active", "inverted-colors: inverted",
];
const DISPLAY = ["color-gamut: p3", "color-gamut: rec2020", "dynamic-range: high"];
const INPUT = ["any-pointer: fine", "any-pointer: coarse", "any-hover: hover"];

/** The keys next to each other at the top left: "qwerty", "azerty", "qwertz". Only Chromium on a computer tells. */
async function readKeyboard(): Promise<string | null> {
  const { keyboard } = navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } };
  // Refused in the frame of another site.
  const keys = await keyboard?.getLayoutMap?.().catch(() => null);
  if (!keys?.size) return null;
  return ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "Semicolon", "BracketLeft", "Backquote"].map((key) => keys.get(key) ?? "").join("");
}

/** What people set once and keep. Two iPhones of one model differ in little else. */
export async function collectSettings(frame: FrameWindow): Promise<SettingsSignal> {
  const { document } = frame;
  const element = document.createElement("div");
  document.body.append(element);
  const style = frame.getComputedStyle(element);
  const size = (css: string) => {
    element.style.cssText = `all:initial;${css}`;
    return Number.parseFloat(style.fontSize) || null;
  };
  const matching = (queries: string[]) => queries.filter((query) => frame.matchMedia?.(`(${query})`).matches);
  // Safari knows this font and gives it the text size of the system. Others ignore the line, and 1px stays.
  const appleSize = size("font-size:1px;font:-apple-system-body");
  const scale = size("font-size:calc(100px * env(preferred-text-scale, 0))");
  const textSize = appleSize !== 1 ? appleSize : scale ? Math.round(scale) / 100 : null;
  const accessibility = [textSize, size("font-size:medium"), size("font:medium monospace"), ...matching(ACCESSIBILITY)].join("|");
  const [display, input] = [matching(DISPLAY), matching(INPUT)];
  element.style.cssText = "all:initial;position:absolute;width:100px;height:100px;overflow:scroll";
  const scrollbarWidth = element.offsetWidth - element.clientWidth;
  element.remove();
  const [accessibilityHash, keyboard] = await Promise.all([sha256(accessibility), readKeyboard()]);
  return { accessibilityHash, display, input, scrollbarWidth, keyboard };
}
