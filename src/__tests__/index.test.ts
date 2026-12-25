import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../collect", async (original) => ({ ...(await original<object>()), collectFast: async () => ({}) }));

import FingerprintIQ from "../index";

describe("FingerprintIQ", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        visitorId: "iq_test123", confidence: 0.95, botProbability: 0.05,
        signals: {}, timestamp: Date.now(),
      }),
    }));
  });

  it("creates an instance with config", () => {
    const fiq = new FingerprintIQ({ apiKey: "fiq_live_test" });
    expect(fiq).toBeInstanceOf(FingerprintIQ);
  });

  it("throws if apiKey is missing", () => {
    expect(() => new FingerprintIQ({ apiKey: "" })).toThrow("apiKey is required");
  });

  it("identify() collects signals and calls API", async () => {
    const fiq = new FingerprintIQ({ apiKey: "fiq_live_test" });
    const result = await fiq.identify();
    expect(result.visitorId).toBe("iq_test123");
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/v1/identify");
    expect(options.method).toBe("POST");
    expect((options.headers as Record<string, string>)["X-API-Key"]).toBe("fiq_live_test");
  });

  it("uses custom endpoint when provided", async () => {
    const fiq = new FingerprintIQ({ apiKey: "fiq_live_test", endpoint: "https://custom.example.com" });
    await fiq.identify();
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string];
    expect(url).toBe("https://custom.example.com/v1/identify");
  });

  it("takes a path on the site itself as endpoint", async () => {
    await new FingerprintIQ({ apiKey: "fiq_live_test", endpoint: "/visit/" }).identify();
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string];
    expect(url).toBe(`${location.origin}/visit/v1/identify`);
  });

  it("track() sends lightweight analytics events", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ data: { accepted: 1 } }),
    }));

    const fiq = new FingerprintIQ({ apiKey: "fiq_live_test", endpoint: "https://custom.example.com" });
    const result = await fiq.track("page_view", {
      siteId: "docs_123",
      path: "/quickstart",
      data: { section: "intro" },
    });

    expect(result.accepted).toBe(1);
    const [url, options] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://custom.example.com/v1/analytics/events");
    expect(options.method).toBe("POST");
    expect((options.headers as Record<string, string>)["X-API-Key"]).toBe("fiq_live_test");
    expect(JSON.parse(options.body as string)).toMatchObject({
      siteId: "docs_123",
      source: "sdk",
      events: [{ type: "page_view", siteId: "docs_123", path: "/quickstart", data: { section: "intro" } }],
    });
  });

  it("sends nothing before identify() is called", async () => {
    new FingerprintIQ({ apiKey: "fiq_live_test" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
  });
});
