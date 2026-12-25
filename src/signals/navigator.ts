import type { NavigatorSignal } from "../types";

export function collectNavigator(): NavigatorSignal {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    hardwareConcurrency: nav.hardwareConcurrency ?? 0,
    deviceMemory: nav.deviceMemory ?? null,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    languages: Array.from(nav.languages ?? []),
    platform: nav.platform ?? "",
  };
}
