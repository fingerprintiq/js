import type { WebGPUSignal } from "../types";

interface Gpu {
  requestAdapter: () => Promise<{ info?: { vendor: string; architecture: string }; features: Set<string> } | null>;
}

export async function collectWebGPU(): Promise<WebGPUSignal> {
  const adapter = await (navigator as Navigator & { gpu?: Gpu }).gpu?.requestAdapter();
  return {
    available: Boolean(adapter),
    vendor: adapter?.info?.vendor ?? "",
    architecture: adapter?.info?.architecture ?? "",
    features: [...(adapter?.features ?? [])].sort(),
  };
}
