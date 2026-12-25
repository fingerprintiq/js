import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../collect", async (original) => ({ ...(await original<object>()), collectFast: async () => ({}) }));

import { useFingerprintIQ } from "../../react";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("useFingerprintIQ", () => {
  it("identifies once with inline options, and again when their value changes", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).endsWith("/v1/identify")) calls += 1;
      return Response.json({ visitorId: "iq_1" });
    }));
    function Page({ user }: { user: string }) {
      const { result } = useFingerprintIQ({ apiKey: "fiq_live_x", identifyOptions: { linkedId: user } });
      return createElement("p", null, result?.visitorId ?? "loading");
    }
    const root = createRoot(document.createElement("div"));
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    act(() => root.render(createElement(Page, { user: "ana" })));
    await settle();
    expect(calls).toBe(1);
    act(() => root.render(createElement(Page, { user: "ben" })));
    await settle();
    expect(calls).toBe(2);
    act(() => root.unmount());
  });
});
