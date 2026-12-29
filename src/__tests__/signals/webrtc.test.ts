import { afterEach, describe, expect, it, vi } from "vitest";
import { collectWebRTC } from "../../signals/webrtc";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("webrtc", () => {
  it("reports the address the STUN server saw, and not the local one", async () => {
    const candidates = [
      "candidate:1 1 udp 2113937151 a1b2.local 50000 typ host",
      "candidate:2 1 udp 1677729535 203.0.113.7 50001 typ srflx raddr 0.0.0.0 rport 0",
    ];
    const close = vi.fn();
    vi.stubGlobal("RTCPeerConnection", class {
      onicecandidate?: (event: { candidate: { candidate: string } | null }) => void;
      close = close;
      createDataChannel() {}
      async createOffer() {}
      async setLocalDescription() {
        queueMicrotask(() => [...candidates.map((candidate) => ({ candidate })), null].forEach((candidate) => this.onicecandidate?.({ candidate })));
      }
    });
    expect(await collectWebRTC()).toEqual({ candidateCount: 2, candidateTypes: ["host", "srflx"], publicAddresses: ["203.0.113.7"] });
    expect(close).toHaveBeenCalled();
  });

  it.each([
    ["the offer takes too long", { createOffer: () => new Promise(() => {}), setLocalDescription: async () => {} }],
    ["no address comes in", { createOffer: async () => {}, setLocalDescription: async () => {} }],
  ])("is there, and empty, when %s", async (_, slow) => {
    vi.useFakeTimers();
    const close = vi.fn();
    vi.stubGlobal("RTCPeerConnection", function () { return { ...slow, close, createDataChannel() {} }; });
    const reading = collectWebRTC();
    await vi.advanceTimersByTimeAsync(1200);
    expect(await reading).toEqual({ candidateCount: 0, timedOut: true, candidateTypes: [], publicAddresses: [] });
    expect(close).toHaveBeenCalledOnce();
  });

  it("fails where the browser refuses a connection", async () => {
    vi.stubGlobal("RTCPeerConnection", function () { return { createOffer: () => Promise.reject(new Error("not allowed")), close() {}, createDataChannel() {} }; });
    await expect(collectWebRTC()).rejects.toThrow("not allowed");
  });

  it("is missing where WebRTC is switched off", async () => {
    vi.stubGlobal("RTCPeerConnection", undefined);
    expect(await collectWebRTC()).toBeNull();
  });
});
