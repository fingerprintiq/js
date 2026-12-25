import type { NetworkSignal, SignalResult } from "../types";

/**
 * How far the browser is from our API, from its own record of the last request.
 * A proxy answers our server quickly and the browser slowly. Empty unless the
 * API sends Timing-Allow-Origin.
 */
export function readNetwork(url: string): { network?: SignalResult<NetworkSignal> } {
  const entry = (performance.getEntriesByName(url) as PerformanceResourceTiming[]).at(-1);
  if (!entry?.requestStart) return {};
  const { connectStart, secureConnectionStart, connectEnd, requestStart, responseStart } = entry;
  return {
    network: {
      value: {
        connectMs: Math.round(connectEnd - connectStart),
        tlsMs: secureConnectionStart ? Math.round(connectEnd - secureConnectionStart) : 0,
        requestMs: Math.round(responseStart - requestStart),
      },
      duration: 0,
    },
  };
}
