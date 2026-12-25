import type { RuntimeVectorSignal } from "../types";

const MEMORY_SIZES = [0.25, 0.5, 1, 2, 4, 8, 16, 32];

export function collectRuntimeVector(): RuntimeVectorSignal {
  const { hardwareConcurrency, deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  const suspiciousFlags: string[] = [];
  if (hardwareConcurrency !== undefined && !(hardwareConcurrency > 0)) suspiciousFlags.push("invalid_hardware_concurrency");
  if (deviceMemory !== undefined && !MEMORY_SIZES.includes(deviceMemory)) suspiciousFlags.push("unexpected_device_memory_bucket");
  return { suspiciousFlags };
}
