import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../signals/integrity", () => ({ collectIntegrity: () => ({ tamperedApis: [], workerMismatch: false, lieScore: 0 }) }));
vi.mock("../signals/workerScope", () => ({ collectWorkerScope: async () => ({ mismatches: ["userAgent"], workerNavigator: { userAgent: "x" } }) }));
vi.mock("../signals/canvas", () => ({ collectCanvas: vi.fn(async () => ({ hash: "c" })) }));
vi.mock("../signals/webgl", () => ({ collectWebGL: vi.fn(() => ({ renderer: "r" })) }));
vi.mock("../signals/math", () => ({ collectMath: () => { throw new Error("blocked"); } }));
vi.mock("../signals/webrtc", () => ({ collectWebRTC: vi.fn(async () => ({ candidateCount: 1, candidateTypes: ["srflx"], publicAddresses: ["203.0.113.7"] })) }));

import { collectFast, collectLate, collectSlow, missingFrom } from "../collect";
import { collectCanvas } from "../signals/canvas";

const options = { detectWallets: false };
/** The server needs these to recognise a visitor or a tool. */
const FIRST = [
  "navigator", "screen", "timezone", "webgl", "math", "cssStyle", "uaClientHints", "resistance",
  "headless", "workerScope", "integrity", "canvas",
];

describe("collection", () => {
  beforeAll(() => { vi.stubGlobal("RTCPeerConnection", class {}); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it("has everything that decides the visitor ID in the first request, even what a browser blocks", async () => {
    const first = await collectFast(options);
    expect(Object.keys(first)).toEqual(expect.arrayContaining(FIRST));
    expect(first.math).toBeNull();
    expect(first.canvas?.value.hash).toBe("c");
  });

  it("names the slow signals that are still to come", async () => {
    expect(missingFrom(await collectFast(options)).sort()).toEqual([
      "behavioralRisk", "codec", "fonts", "incognito", "intl", "speech", "webgpu", "webrtc",
    ]);
  });

  it("marks the page as altered when the worker disagrees", async () => {
    expect((await collectFast(options)).integrity?.value.workerMismatch).toBe(true);
  });

  it("asks about wallets only when told to", async () => {
    expect(await collectFast(options)).not.toHaveProperty("wallets");
    expect(await collectFast({ detectWallets: true })).toHaveProperty("wallets.value.count", 0);
  });

  it("does not repeat costly work", async () => {
    vi.mocked(collectCanvas).mockClear();
    await collectFast(options);
    expect(collectCanvas).not.toHaveBeenCalled();
  });

  it("gives the late signals that are ready, with a new look for automation", async () => {
    const pending = missingFrom(await collectFast(options));
    expect(Object.keys(collectLate(pending, options)).sort()).toEqual(["behavioralRisk", "headless"]);
    await collectSlow(async () => {});
    expect(Object.keys(collectLate(pending, options)).sort()).toEqual([...pending, "headless"].sort());
    expect(collectLate(pending, options).webrtc?.value.publicAddresses).toEqual(["203.0.113.7"]);
    expect(missingFrom(await collectFast(options))).toEqual(["behavioralRisk"]);
  }, 10_000);
});

it("starts no more slow signals once it is told to stop, and a later call reads the rest", async () => {
  vi.resetModules();
  const page = await import("../collect");
  const stop = new AbortController();
  let steps = 0;
  await page.collectSlow(async () => { if (++steps === 3) stop.abort(); }, stop.signal);
  expect(steps).toBe(3);
  expect(page.missingFrom(page.collectLate(["fonts", "intl"], options))).toEqual(expect.arrayContaining(["fonts", "intl"]));
  await page.collectSlow(async () => {});
  expect(Object.keys(page.collectLate(["fonts", "intl"], options))).toEqual(expect.arrayContaining(["fonts", "intl"]));
}, 10_000);

it("says in the first request that a browser has no WebRTC", async () => {
  vi.resetModules();
  const page = await import("../collect");
  const first = await page.collectFast(options);
  expect(first.webrtc).toBeNull();
  expect(page.missingFrom(first)).not.toContain("webrtc");
});

describe("a browser without graphics", () => {
  beforeAll(() => { vi.stubGlobal("RTCPeerConnection", class {}); });
  afterAll(() => { vi.unstubAllGlobals(); });

  const firstRequest = async (connect: () => Promise<any>) => {
    vi.resetModules();
    vi.mocked((await import("../signals/webgl")).collectWebGL).mockReturnValue(null);
    vi.mocked((await import("../signals/webrtc")).collectWebRTC).mockImplementation(connect);
    const page = await import("../collect");
    const first = await page.collectFast(options);
    return { first, pending: page.missingFrom(first) };
  };

  it("says in the first request that WebRTC fails, if that shows at once", async () => {
    const { first, pending } = await firstRequest(() => Promise.reject(new Error("not allowed")));
    expect(first).toMatchObject({ webgl: null, webrtc: null });
    expect(pending).not.toContain("webrtc");
  });

  it("does not wait for a slow connection, and does not call it missing", async () => {
    let connecting = false;
    const { first, pending } = await firstRequest(async () => {
      connecting = true;
      await new Promise((resolve) => setTimeout(resolve, 250));
      connecting = false;
      return null;
    });
    // Bots leave within a third of a second, so the first request may not wait for this.
    expect(connecting).toBe(true);
    expect(first).not.toHaveProperty("webrtc");
    expect(pending).toContain("webrtc");
  });
});
