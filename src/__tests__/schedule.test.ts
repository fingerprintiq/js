import { describe, expect, it, vi } from "vitest";
import { breathe } from "../schedule";

describe("breathe", () => {
  it("lets the page work after a long task, and only then", async () => {
    await breathe();
    let ran = false;
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { ran = true; };
    const now = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 60_000);
    channel.port2.postMessage(null);
    await breathe();
    now.mockRestore();
    channel.port1.close();
    expect(ran).toBe(true);
  });
});
