import { afterEach, expect, it, vi } from "vitest";
import { version } from "../../../package.json";
import { withFrame, type FrameWindow } from "../../frame";
import { collectSettings } from "../../signals/settings";
import { SDK_VERSION } from "../../version";

afterEach(() => { vi.unstubAllGlobals(); });

const read = (matches: string[] = []) => withFrame((frame) => {
  Object.assign(frame, { matchMedia: (query: string) => ({ matches: matches.includes(query) }) });
  return collectSettings(frame as FrameWindow);
});

it("reads the display and the input, and leaves the page as it was", async () => {
  const before = document.documentElement.outerHTML;
  const settings = await read(["(color-gamut: p3)", "(any-pointer: coarse)"]);
  expect(settings).toMatchObject({ input: ["any-pointer: coarse"], display: ["color-gamut: p3"], scrollbarWidth: 0, keyboard: null });
  expect(document.documentElement.outerHTML).toBe(before);
});

it("tells settings for accessibility apart without saying which are on", async () => {
  const [usual, again, still, bold] = await Promise.all([[], [], ["(prefers-reduced-motion: reduce)"], ["(prefers-contrast: more)"]].map(read));
  expect(again).toEqual(usual);
  expect(new Set([usual, still, bold].map((settings) => settings!.accessibilityHash)).size).toBe(3);
  expect(JSON.stringify([still, bold])).not.toMatch(/motion|contrast/);
});

it("reads the keyboard where the browser tells, and goes on where it refuses", async () => {
  const keys = new Map(Object.entries({ KeyQ: "a", KeyW: "z", KeyE: "e", KeyR: "r", KeyT: "t", KeyY: "y", Semicolon: "m", BracketLeft: "^", Backquote: "²" }));
  vi.stubGlobal("navigator", { keyboard: { getLayoutMap: async () => keys } });
  expect((await read()).keyboard).toBe("azertym^²");
  vi.stubGlobal("navigator", { keyboard: { getLayoutMap: () => Promise.reject(new DOMException("frame", "SecurityError")) } });
  expect((await read()).keyboard).toBeNull();
});

it("tells the server the version that npm has", () => {
  expect(SDK_VERSION).toBe(version);
});
