/** @vitest-environment jsdom */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { defineComponent, h } from "vue";

const collect = vi.hoisted(() => ({ collectFast: vi.fn(async () => ({})), collectSlow: vi.fn(async (_pause: unknown, _signal?: AbortSignal) => {}) }));
vi.mock("../collect", async (original) => ({ ...(await original<object>()), ...collect }));
const idle = () => new Promise((resolve) => setTimeout(resolve, 150));

import { useFingerprintIQ } from "./index";

describe("useFingerprintIQ (vue)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  describe("reading ahead", () => {
    const form = (options: { manual?: boolean; prepare?: boolean } = { prepare: true }) => {
      const probe: { state?: ReturnType<typeof useFingerprintIQ> } = {};
      const wrapper = mount(defineComponent({
        setup() {
          probe.state = useFingerprintIQ({ apiKey: "fiq_live_test", ...options });
          return () => h("div");
        },
      }));
      return { wrapper, state: probe.state! };
    };

    it("reads once for a form, sends nothing, and stops when the form goes", async () => {
      const { wrapper } = form();
      await idle();
      expect(collect.collectSlow).toHaveBeenCalledTimes(1);
      expect(fetch).not.toHaveBeenCalled();
      wrapper.unmount();
      expect(collect.collectSlow.mock.calls[0]![1]!.aborted).toBe(true);
    });

    it("does not start once the form is gone", async () => {
      form().wrapper.unmount();
      await idle();
      expect(collect.collectFast).not.toHaveBeenCalled();
    });

    it("reads nothing with manual: true alone, until you ask", async () => {
      const { state } = form({ manual: true });
      await idle();
      expect(collect.collectFast).not.toHaveBeenCalled();
      expect(collect.collectSlow).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      await state.prepare();
      expect(collect.collectSlow).toHaveBeenCalledTimes(1);
    });
  });
});
