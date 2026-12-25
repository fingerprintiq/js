import { beforeEach, describe, expect, it, vi } from "vitest";

const collect = vi.hoisted(() => vi.fn());
vi.mock("../collect", async (original) => ({ ...(await original<object>()), collectFast: collect }));

import FingerprintIQ from "../index";

const answer = () => Response.json({ visitorId: "iq_1" });
let modes: boolean[];
let respond: (keepalive: boolean) => Promise<Response>;

beforeEach(() => {
  collect.mockResolvedValue({});
  modes = [];
  respond = async () => answer();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!String(url).endsWith("/v1/identify")) return new Response("{}");
    modes.push(init?.keepalive === true);
    return respond(init?.keepalive === true);
  }));
});

const identify = (timeout?: number) => new FingerprintIQ({ apiKey: "fiq_live_abcdefgh", timeout }).identify();

describe("a visitor who leaves the page", () => {
  it("still has the visit sent", async () => {
    await identify();
    expect(modes).toEqual([true]);
  });

  it("sends bodies over the browser limit the normal way, counting bytes, not characters", async () => {
    collect.mockResolvedValue({ fonts: "é".repeat(35_000) });
    await identify();
    expect(modes).toEqual([false]);
  });

  it("falls back when the browser refuses keepalive", async () => {
    respond = async (keepalive) => { if (keepalive) throw new TypeError("Failed to fetch"); return answer(); };
    expect((await identify()).visitorId).toBe("iq_1");
    expect(modes).toEqual([true, false]);
  });

  it("does not send a visit twice when the connection breaks later", async () => {
    respond = async () => { await new Promise((r) => setTimeout(r, 80)); throw new TypeError("Failed to fetch"); };
    await expect(identify()).rejects.toThrow("Failed to fetch");
    expect(modes).toEqual([true]);
  });

  it("does not send a visit twice when leaving the page ends the call", async () => {
    respond = async () => { setTimeout(() => window.dispatchEvent(new Event("pagehide")), 5); throw new TypeError("Failed to fetch"); };
    await expect(identify()).rejects.toThrow("Failed to fetch");
    expect(modes).toEqual([true]);
  });

  it("does not retry an error answer from the API", async () => {
    respond = async () => new Response("slow down", { status: 429 });
    await expect(identify()).rejects.toThrow("429");
    expect(modes).toEqual([true]);
  });
});
