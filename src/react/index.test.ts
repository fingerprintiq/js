// sdk/src/react/index.test.ts
/** @vitest-environment jsdom */
import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";

const collect = vi.hoisted(() => ({ collectFast: vi.fn(async () => ({})), collectSlow: vi.fn(async (_pause: unknown, _signal?: AbortSignal) => {}) }));
vi.mock("../collect", async (original) => ({ ...(await original<object>()), ...collect }));
const idle = () => new Promise((resolve) => setTimeout(resolve, 150));

import { useFingerprintIQ } from "./index";

describe("useFingerprintIQ", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Reflect.deleteProperty(navigator, "userAgentData");
    sessionStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({
          visitorId: "iq_hook_test",
          confidence: 0.95,
          botProbability: 0.05,
          signals: {},
          timestamp: Date.now(),
        }),
      }),
    );
  });

  it("auto-identifies on mount and exposes result", async () => {
    const { result } = renderHook(() =>
      useFingerprintIQ({ apiKey: "fiq_live_test" }),
    );

    expect(result.current.loading).toBe(true);
    expect(result.current.result).toBe(null);

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.result?.visitorId).toBe("iq_hook_test");
    expect(result.current.error).toBe(null);
  });

  it("skips auto-identify when manual=true", async () => {
    const { result } = renderHook(() =>
      useFingerprintIQ({ apiKey: "fiq_live_test", manual: true }),
    );

    expect(result.current.loading).toBe(false);
    expect(result.current.result).toBe(null);
  });

  it("captures errors from identify()", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: vi.fn().mockResolvedValue("boom"),
      }),
    );

    const { result } = renderHook(() =>
      useFingerprintIQ({ apiKey: "fiq_live_test" }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.result).toBe(null);
  });

  it("re-fetches when identify() is called manually", async () => {
    const { result } = renderHook(() =>
      useFingerprintIQ({ apiKey: "fiq_live_test", manual: true }),
    );

    // manual: true — nothing happens yet
    expect(result.current.loading).toBe(false);
    expect(result.current.result).toBe(null);

    await act(async () => {
      await result.current.identify();
    });

    expect(result.current.result?.visitorId).toBe("iq_hook_test");
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe(null);
  });

  it("uses the latest config after rerender", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        visitorId: "iq_hook_test",
        confidence: 0.95,
        botProbability: 0.05,
        signals: {},
        timestamp: Date.now(),
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ endpoint }) =>
        useFingerprintIQ({
          apiKey: "fiq_live_test",
          endpoint,
          manual: true,
        }),
      {
        initialProps: { endpoint: "https://old.fingerprintiq.test" },
      },
    );

    rerender({ endpoint: "https://new.fingerprintiq.test" });

    await act(async () => {
      await result.current.identify();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://new.fingerprintiq.test/v1/identify",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "X-API-Key": "fiq_live_test" }),
      }),
    );
  });

  describe("reading ahead", () => {
    const form = () => useFingerprintIQ({ apiKey: "fiq_live_test", prepare: true });

    it("reads once for a form, and sends nothing", async () => {
      const { result, rerender } = renderHook(() => form());
      rerender();
      await act(idle);
      rerender();
      await act(idle);
      expect(collect.collectSlow).toHaveBeenCalledTimes(1);
      expect(fetch).not.toHaveBeenCalled();
      expect(result.current.loading).toBe(false);
    });

    it("reads once in StrictMode, which mounts twice", async () => {
      renderHook(() => form(), { wrapper: StrictMode });
      await act(idle);
      expect(collect.collectFast).toHaveBeenCalledTimes(1);
      expect(collect.collectSlow).toHaveBeenCalledTimes(1);
    });

    it("reads nothing with manual: true alone, because the site may still wait for a yes", async () => {
      const { result } = renderHook(() => useFingerprintIQ({ apiKey: "fiq_live_test", manual: true }));
      await act(idle);
      expect(collect.collectFast).not.toHaveBeenCalled();
      expect(collect.collectSlow).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();

      await act(() => result.current.prepare());
      expect(collect.collectSlow).toHaveBeenCalledTimes(1);
      expect(fetch).not.toHaveBeenCalled();
    });

    it("starts when prepare turns true after the yes", async () => {
      const { rerender } = renderHook(
        ({ agreed }) => useFingerprintIQ({ apiKey: "fiq_live_test", manual: true, prepare: agreed }),
        { initialProps: { agreed: false } },
      );
      await act(idle);
      expect(collect.collectFast).not.toHaveBeenCalled();
      rerender({ agreed: true });
      await act(idle);
      expect(collect.collectSlow).toHaveBeenCalledTimes(1);
      expect(fetch).not.toHaveBeenCalled();
    });

    it("does not start once the form is gone, and stops when it goes", async () => {
      renderHook(() => form()).unmount();
      await idle();
      expect(collect.collectFast).not.toHaveBeenCalled();

      const { unmount } = renderHook(() => form());
      await act(idle);
      const signal = collect.collectSlow.mock.calls[0]![1]!;
      expect(signal.aborted).toBe(false);
      unmount();
      expect(signal.aborted).toBe(true);
    });

    it("does not get in the way of an early identify()", async () => {
      const { result } = renderHook(() => form());
      await act(async () => { await result.current.identify({ complete: true }); });
      expect(result.current.result?.visitorId).toBe("iq_hook_test");
      expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/v1/identify"))).toHaveLength(1);
    });

    it("keeps a failure to itself", async () => {
      collect.collectFast.mockRejectedValueOnce(new Error("no document"));
      const { result } = renderHook(() => form());
      await act(idle);
      expect(result.current.error).toBe(null);
    });

    it("leaves a hook that identifies on mount alone", async () => {
      renderHook(() => useFingerprintIQ({ apiKey: "fiq_live_test" }));
      await act(idle);
      expect(collect.collectFast).toHaveBeenCalledTimes(1);
    });
  });
});
