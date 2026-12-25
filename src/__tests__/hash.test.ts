import { describe, it, expect } from "vitest";
import { sha256 } from "../hash";

describe("sha256", () => {
  it("returns consistent 64-char hex string", async () => {
    const result = await sha256("test input");
    expect(result).toHaveLength(64);
    expect(result).toMatch(/^[0-9a-f]{64}$/);
    const result2 = await sha256("test input");
    expect(result2).toBe(result);
  });

  it("returns different hashes for different inputs", async () => {
    const a = await sha256("input a");
    const b = await sha256("input b");
    expect(a).not.toBe(b);
  });
});
