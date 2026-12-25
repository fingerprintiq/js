/** @vitest-environment jsdom */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { defineComponent, h } from "vue";

vi.mock("../collect", async (original) => ({ ...(await original<object>()), collectFast: async () => ({}) }));

import { useFingerprintIQ } from "./index";

describe("useFingerprintIQ (vue)", () => {
  beforeEach(() => {
    Reflect.deleteProperty(navigator, "userAgentData");
    sessionStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({
          visitorId: "iq_vue_test",
          confidence: 0.95,
          botProbability: 0.05,
          signals: {},
          timestamp: Date.now(),
        }),
      }),
    );
  });

  it("auto-identifies on mount and exposes reactive result", async () => {
    const probe: { state?: ReturnType<typeof useFingerprintIQ> } = {};
    const Component = defineComponent({
      setup() {
        probe.state = useFingerprintIQ({ apiKey: "fiq_live_test" });
        return () => h("div");
      },
    });

    mount(Component);
    await flushPromises();

    expect(probe.state?.result.value?.visitorId).toBe("iq_vue_test");
    expect(probe.state?.loading.value).toBe(false);
    expect(probe.state?.error.value).toBe(null);
  });
});
