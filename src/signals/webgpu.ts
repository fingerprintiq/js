import type { WebGPUSignal } from "../types";
import { sha256 } from "../hash";

interface Gpu {
  requestAdapter: () => Promise<{ info?: { vendor: string; architecture: string }; features: Set<string>; limits?: object } | null>;
}

export async function collectWebGPU(): Promise<WebGPUSignal> {
  const adapter = await (navigator as Navigator & { gpu?: Gpu }).gpu?.requestAdapter();
  const limits: string[] = [];
  // They are getters of its class, which Object.keys does not list.
  for (const name in adapter?.limits) limits.push(`${name}:${(adapter.limits as unknown as Record<string, unknown>)[name]}`);
  return {
    available: Boolean(adapter),
    vendor: adapter?.info?.vendor ?? "",
    architecture: adapter?.info?.architecture ?? "",
    features: [...(adapter?.features ?? [])].sort(),
    limitsHash: limits.length ? await sha256(limits.sort().join("|")) : null,
  };
}
