import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectWorkerScope } from "../../signals/workerScope";
import type { WebGLSignal } from "../../types";

const PAGE = { hardwareConcurrency: 8, platform: "MacIntel", userAgent: "Mozilla/5.0 (Macintosh)", languages: ["en-US", "en"], maxTouchPoints: 0 };
const graphics = async () => ({ renderer: "Apple M1", vendor: "Apple" }) as WebGLSignal;
let reply: Record<string, unknown> | "error";

beforeEach(() => {
  for (const [name, value] of Object.entries(PAGE)) Object.defineProperty(navigator, name, { configurable: true, value });
  vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL() {} });
  vi.stubGlobal("Worker", class {
    onmessage?: (event: object) => void;
    onerror?: (event: object) => void;
    constructor() {
      queueMicrotask(() => (reply === "error" ? this.onerror?.({ preventDefault() {} }) : this.onmessage?.({ data: reply })));
    }
    terminate() {}
  });
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  reply = { hardwareConcurrency: 8, platform: "MacIntel", userAgent: PAGE.userAgent, language: "en-US", timezone, webglRenderer: "Apple M1", webglVendor: "Apple" };
});
afterEach(() => {
  Object.keys(PAGE).forEach((name) => Reflect.deleteProperty(navigator, name));
  vi.unstubAllGlobals();
});

describe("worker", () => {
  it("agrees with the page in an ordinary browser", async () => {
    expect(await collectWorkerScope(graphics)).toEqual({ mismatches: [], workerNavigator: {} });
  });

  it("reports what a tool forgot to fake", async () => {
    Object.assign(reply, { platform: "Linux x86_64", language: "de" });
    expect(await collectWorkerScope(graphics)).toEqual({
      mismatches: ["platform", "languages"], workerNavigator: { platform: "Linux x86_64", language: "de" },
    });
  });

  it("knows that an iPad asking for desktop sites calls itself a Mac on the page only", async () => {
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
    Object.assign(reply, { platform: "iPad" });
    expect((await collectWorkerScope(graphics))?.mismatches).toEqual([]);
  });

  it("does not compare what the worker cannot see", async () => {
    Object.assign(reply, { webglRenderer: undefined, webglVendor: undefined });
    expect((await collectWorkerScope(graphics))?.mismatches).toEqual([]);
  });

  it("is missing when the site forbids workers", async () => {
    reply = "error";
    expect(await collectWorkerScope(graphics)).toBeNull();
  });
});
