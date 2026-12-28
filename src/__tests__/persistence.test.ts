import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../collect", async (original) => ({ ...(await original<object>()), collectFast: async () => ({}) }));

import FingerprintIQ from "../index";

const KEY = "fiq_live_abcdefgh12345678";
let sent: Array<Record<string, unknown>>;

beforeEach(() => {
  localStorage.clear();
  for (const pair of document.cookie.split("; ")) document.cookie = `${pair.split("=")[0]}=; Max-Age=0; Path=/`;
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!String(url).endsWith("/v1/identify")) return new Response("{}");
    sent.push(JSON.parse(String(init?.body)));
    await new Promise((resolve) => setTimeout(resolve, 5));
    return Response.json({ visitorId: "iq_1", visitorToken: "fiq1.iq_1.mac" });
  }));
});

const stored = () => [Object.keys(localStorage).filter((k) => k.startsWith("fiq_vid")), document.cookie];

describe("persistence", () => {
  it("stores and sends nothing by default, even if a server returns a token", async () => {
    await new FingerprintIQ({ apiKey: KEY }).identify();
    expect(sent[0]).not.toHaveProperty("persistence");
    expect(stored()).toEqual([[], ""]);
  });

  it("sends the stored token on the next visit", async () => {
    await new FingerprintIQ({ apiKey: KEY, persistence: "storage" }).identify();
    await new FingerprintIQ({ apiKey: KEY, persistence: "storage" }).identify();
    expect(sent[0]).toMatchObject({ persistence: true });
    expect(sent[0]).not.toHaveProperty("visitorToken");
    expect(sent[1]).toMatchObject({ visitorToken: "fiq1.iq_1.mac" });
  });

  it("forgets the last answer together with the token", async () => {
    for (const storage of ["localStorage", "sessionStorage"] as const) {
      await new FingerprintIQ({ apiKey: KEY, persistence: "storage", cache: { storage } }).identify();
      expect(JSON.stringify({ ...window[storage] })).toContain("iq_1");
      // A page of the same site that keeps no answers itself.
      new FingerprintIQ({ apiKey: KEY }).clearVisitorToken();
      expect([Object.keys(localStorage), Object.keys(sessionStorage), document.cookie]).toEqual([[], [], ""]);
    }
  });

  it("lets the server decide with auto, and stores only what it gets", async () => {
    await new FingerprintIQ({ apiKey: KEY, persistence: "auto" }).identify();
    expect(sent[0]).toMatchObject({ persistence: "auto" });
    expect(localStorage.getItem("fiq_vid_12345678")).toBe("fiq1.iq_1.mac");

    localStorage.clear();
    document.cookie = "fiq_vid_12345678=; Max-Age=0; Path=/";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ visitorId: "iq_1" })));
    await new FingerprintIQ({ apiKey: KEY, persistence: "auto" }).identify();
    expect(stored()).toEqual([[], ""]);
  });

  it("recovers from the cookie when localStorage was cleared", async () => {
    await new FingerprintIQ({ apiKey: KEY, persistence: "storage" }).identify();
    localStorage.clear();
    await new FingerprintIQ({ apiKey: KEY, persistence: "storage" }).identify();
    expect(sent[1]).toMatchObject({ visitorToken: "fiq1.iq_1.mac" });
  });

  it("leaves a cookie alone that the site's own server has set", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ visitorId: "iq_1", visitorToken: "fiq1.iq_1.mac" }, { headers: { "x-fiq-cookie": "set" } })));
    const fiq = new FingerprintIQ({ apiKey: KEY, persistence: "storage", endpoint: "/visit" });
    await fiq.identify();
    expect(document.cookie).toBe("");
    expect(localStorage.getItem("fiq_vid_12345678")).toBe("fiq1.iq_1.mac");
    document.cookie = "fiq_vid_12345678=fiq1.iq_1.mac; Path=/"; // what the server's cookie looks like
    fiq.clearVisitorToken();
    expect(stored()).toEqual([[], ""]);
  });

  it("does not send one project's token to another", async () => {
    await new FingerprintIQ({ apiKey: KEY, persistence: "storage" }).identify();
    await new FingerprintIQ({ apiKey: "fiq_live_other000", persistence: "storage" }).identify();
    expect(sent[1]).not.toHaveProperty("visitorToken");
  });

  it("forgets on request", async () => {
    const fiq = new FingerprintIQ({ apiKey: KEY, persistence: "storage" });
    await fiq.identify();
    fiq.clearVisitorToken();
    expect(stored()).toEqual([[], ""]);
  });
});

describe("calls made at the same time", () => {
  it("share one request when they ask the same thing", async () => {
    const [a, b] = await Promise.all([
      new FingerprintIQ({ apiKey: KEY }).identify(),
      new FingerprintIQ({ apiKey: KEY }).identify(),
    ]);
    expect(sent).toHaveLength(1);
    expect(a).toEqual(b);
  });

  it("run one after another when they differ, so the second has the token", async () => {
    const config = { apiKey: KEY, persistence: "storage" } as const;
    await Promise.all([
      new FingerprintIQ(config).identify(),
      new FingerprintIQ(config).identify({ linkedId: "user-1" }),
    ]);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ linkedId: "user-1", visitorToken: "fiq1.iq_1.mac" });
  });

  it("still lets the second try when the first fails", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => new Response("{}"));
    const fiq = new FingerprintIQ({ apiKey: KEY });
    await fiq.identify().catch(() => {});
    await expect(fiq.identify()).resolves.toMatchObject({ visitorId: "iq_1" });
  });
});
