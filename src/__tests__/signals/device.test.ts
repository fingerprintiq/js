import { afterEach, describe, expect, it, vi } from "vitest";
import { collectGeometryVector } from "../../signals/geometryVector";
import { collectResistance } from "../../signals/resistance";
import { collectRuntimeVector } from "../../signals/runtimeVector";
import { collectScreen } from "../../signals/screen";
import { collectTimezone } from "../../signals/timezone";
import { collectVirtualization } from "../../signals/virtualization";
import type { WebGLSignal } from "../../types";

const PIXEL = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
const FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0";

const changed = new Set<string>();
function onNavigator(fields: Record<string, unknown>) {
  for (const [name, value] of Object.entries(fields)) {
    Object.defineProperty(navigator, name, { configurable: true, value });
    changed.add(name);
  }
}
afterEach(() => {
  changed.forEach((name) => Reflect.deleteProperty(navigator, name));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("geometry", () => {
  function flags(inner: [number, number], outer: [number, number], touch = 0) {
    vi.stubGlobal("innerWidth", inner[0]);
    vi.stubGlobal("innerHeight", inner[1]);
    vi.stubGlobal("outerWidth", outer[0]);
    vi.stubGlobal("outerHeight", outer[1]);
    onNavigator({ maxTouchPoints: touch });
    return collectGeometryVector().suspiciousFlags;
  }

  it("accepts an ordinary window", () => {
    expect(flags([1512, 780], [1512, 868])).toEqual([]);
  });

  it("does not judge touch screens, where pinching changes sizes", () => {
    expect(flags([980, 1743], [393, 852], 5)).toEqual([]);
  });

  it("checks rotation in Chromium only, because iPads always report a portrait screen", () => {
    vi.stubGlobal("screen", { width: 820, height: 1180, orientation: { type: "landscape-primary" } });
    expect(flags([1180, 700], [1180, 820])).toEqual([]);
    onNavigator({ userAgentData: {} });
    expect(flags([1180, 700], [1180, 820])).toEqual(["orientation_screen_mismatch"]);
  });
});

describe("screen", () => {
  const panel = (width: number, height: number, ratio: number) => {
    vi.stubGlobal("screen", { width, height, availWidth: width, availHeight: height, colorDepth: 24 });
    vi.stubGlobal("devicePixelRatio", ratio);
    return collectScreen().panel;
  };

  it("gives one panel size however the device is turned", () => {
    expect(panel(393, 852, 3)).toBe("393x852");
    expect(panel(852, 393, 3)).toBe("393x852");
  });

  it("gives one panel size at any page zoom", () => {
    expect(panel(1512, 982, 2)).toBe(panel(1512, 982, 1));
    // Firefox scales the screen size with the zoom.
    onNavigator({ userAgent: FIREFOX });
    expect(panel(1512, 982, 2)).toBe(panel(756, 491, 4));
  });
});

describe("timezone", () => {
  it.each([
    ["Asia/Kolkata", -330, false],
    ["America/Los_Angeles", 480, false],
    ["Pacific/Auckland", 480, true],
  ])("compares %s with an offset of %i minutes", (timeZone, offset, isSpoofed) => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 0, 1, 23, 30) });
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(offset);
    expect(collectTimezone()).toEqual({ reported: timeZone, isSpoofed });
  });
});

describe("runtime", () => {
  it("knows which memory sizes browsers report", () => {
    onNavigator({ hardwareConcurrency: 8, deviceMemory: 32 });
    expect(collectRuntimeVector().suspiciousFlags).toEqual([]);
    onNavigator({ hardwareConcurrency: 0, deviceMemory: 6 });
    expect(collectRuntimeVector().suspiciousFlags).toEqual(["invalid_hardware_concurrency", "unexpected_device_memory_bucket"]);
  });
});

describe("virtualization", () => {
  const gpu = (renderer: string) => ({ renderer, vendor: "" }) as WebGLSignal;

  it("accepts a phone with nine cores", () => {
    onNavigator({ userAgent: PIXEL, hardwareConcurrency: 9, deviceMemory: 8 });
    expect(collectVirtualization(gpu("Mali-G715"))).toMatchObject({ emulatorDetected: false, indicators: [] });
  });

  it("finds a phone with the hardware of a server", () => {
    onNavigator({ userAgent: PIXEL, hardwareConcurrency: 48, deviceMemory: 8 });
    expect(collectVirtualization(gpu("Mali-G715"))).toMatchObject({ emulatorDetected: true, indicators: ["mobile_ua_desktop_specs"] });
  });

  it("needs two signs for a virtual machine", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    vi.stubGlobal("screen", { width: 1024, height: 768 });
    expect(collectVirtualization(null).vmDetected).toBe(false);
    expect(collectVirtualization(gpu("ANGLE (VMware, SVGA3D)"))).toMatchObject({ vmDetected: true });
  });
});

describe("resistance", () => {
  it("asks Brave", async () => {
    onNavigator({ brave: { isBrave: async () => true } });
    expect(await collectResistance()).toEqual({ browser: "brave" });
  });

  it("finds nothing in an ordinary browser", async () => {
    expect(await collectResistance()).toEqual({ browser: null });
  });
});
