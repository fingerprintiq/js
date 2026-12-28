import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const collect = vi.hoisted(() => ({
  collectFast: vi.fn(async () => ({ canvas: null })),
  collectSlow: vi.fn(async () => {}),
  collectLate: vi.fn(() => ({ fonts: null, headless: { value: { markers: [] }, duration: 0 } })),
  missingFrom: vi.fn((signals: object) => ("fonts" in signals ? [] : ["fonts"])),
}));
vi.mock("../collect", () => collect);

import FingerprintIQ from "../index";

let sent: Array<{ path: string; body: Record<string, unknown>; init: RequestInit }>;
let answer: () => Response;

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  answer = () => Response.json({ visitorId: "iq_1", followUp: "token" });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    sent.push({ path: new URL(url).pathname, body: JSON.parse(String(init.body)), init });
    return String(url).endsWith("/follow-up") ? new Response(null, { status: 204 }) : answer();
  }));
});
afterEach(() => vi.useRealTimers());

const identify = (options?: { complete?: boolean }) => new FingerprintIQ({ apiKey: "fiq_live_abcdefgh" }).identify(options);
const paths = () => sent.map((request) => request.path);

describe("the slow signals", () => {
  it("follow in one request after the answer", async () => {
    const result = await identify();
    expect(paths()).toEqual(["/v1/identify"]);
    expect(sent[0]!.body.pending).toEqual(["fonts"]);
    expect(result).toEqual({ visitorId: "iq_1" });

    await vi.advanceTimersByTimeAsync(6000);
    expect(paths()).toEqual(["/v1/identify", "/v1/identify/follow-up"]);
    expect(sent[1]!.body).toEqual({ followUp: "token", signals: { fonts: null, headless: { value: { markers: [] }, duration: 0 } } });
    expect(sent[1]!.init).toMatchObject({ keepalive: true, credentials: "include", headers: { "X-API-Key": "fiq_live_abcdefgh" } });
  });

  it("go out at once when the visitor leaves", async () => {
    collect.collectSlow.mockImplementationOnce(() => new Promise(() => {}));
    await identify();
    window.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(paths()).toEqual(["/v1/identify", "/v1/identify/follow-up"]);
    window.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(9000);
    expect(sent).toHaveLength(2);
  });

  it("stay home when the server does not ask for them", async () => {
    answer = () => Response.json({ visitorId: "iq_1" });
    await identify();
    await vi.advanceTimersByTimeAsync(9000);
    expect(sent).toHaveLength(1);
  });

  it("travel in the only request with complete: true", async () => {
    answer = () => Response.json({ visitorId: "iq_1" });
    await identify({ complete: true });
    expect(collect.collectSlow).toHaveBeenCalled();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).not.toHaveProperty("pending");
    expect(sent[0]!.body.signals).toMatchObject({ canvas: null, fonts: null });
  });

  it("hold up complete: true for half of the time limit at most, and follow later", async () => {
    let ready = () => {};
    collect.collectSlow.mockImplementation(() => new Promise<void>((resolve) => { ready = resolve; }));
    collect.collectLate.mockReturnValueOnce({ headless: { value: { markers: [] }, duration: 0 } } as never);
    const result = identify({ complete: true });
    await vi.advanceTimersByTimeAsync(2400);
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(await result).toEqual({ visitorId: "iq_1" });
    expect(sent[0]!.body.pending).toEqual(["fonts"]);
    ready();
    await vi.advanceTimersByTimeAsync(6000);
    expect(paths()).toEqual(["/v1/identify", "/v1/identify/follow-up"]);
    collect.collectSlow.mockImplementation(async () => {});
  });

  it("can be read ahead of time, which sends nothing", async () => {
    collect.collectSlow.mockClear();
    const ready = new FingerprintIQ({ apiKey: "fiq_live_abcdefgh" }).prepare();
    await vi.advanceTimersByTimeAsync(100);
    await ready;
    expect(collect.collectSlow).toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it("can be read ahead without a rejection that nobody handles", async () => {
    collect.collectFast.mockRejectedValueOnce(new Error("no document"));
    const ready = new FingerprintIQ({ apiKey: "fiq_live_abcdefgh" }).prepare();
    await vi.advanceTimersByTimeAsync(100);
    await expect(ready).resolves.toBeUndefined();
  });

  it("fail without a word", async () => {
    await identify();
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(9000);
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/follow-up")).length).toBeGreaterThan(0);
  });
});

it("keeps secrets in the page's address at home", async () => {
  history.replaceState(null, "", "/reset-password/s3cretS3cretS3cret?token=s3cretS3cretS3cret&plan=pro");
  const fiq = new FingerprintIQ({ apiKey: "fiq_live_abcdefgh" });
  await fiq.identify();
  await fiq.track("page_view");
  expect(new URL(String(sent[0]!.body.url)).pathname).toBe("/reset-password/[redacted]");
  expect(sent[1]!.path).toBe("/v1/analytics/events");
  expect(JSON.stringify(sent)).toContain("plan=pro");
  expect(JSON.stringify(sent)).not.toContain("s3cret");
  history.replaceState(null, "", "/");
});

it("gives up after the time limit, also when the answer stalls half way or signals took their share", async () => {
  collect.collectSlow.mockImplementationOnce(() => new Promise(() => {}));
  vi.mocked(fetch).mockImplementation(async (_url, init) => new Response(new ReadableStream({
    start(body) {
      body.enqueue(new TextEncoder().encode('{"visitorId":'));
      init!.signal!.addEventListener("abort", () => body.error(init!.signal!.reason));
    },
  })));
  const result = new FingerprintIQ({ apiKey: "fiq_live_abcdefgh", timeout: 3000 }).identify({ complete: true }).then(() => "answered", (error: Error) => error.name);
  const state = () => Promise.race([result, Promise.resolve("waiting")]);
  await vi.advanceTimersByTimeAsync(2900);
  expect(await state()).toBe("waiting");
  await vi.advanceTimersByTimeAsync(200);
  expect(await state()).toBe("AbortError");
});
