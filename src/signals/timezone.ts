import type { TimezoneSignal } from "../types";

/** Minutes east of UTC that a time zone has at this moment. */
function offsetOf(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(at);
  const [year, month, day, hour, minute] = ["year", "month", "day", "hour", "minute"].map((type) =>
    Number(parts.find((part) => part.type === type)?.value),
  );
  const minuteStart = Math.floor(at.getTime() / 60_000);
  return Date.UTC(year!, month! - 1, day, hour, minute) / 60_000 - minuteStart;
}

export function collectTimezone(): TimezoneSignal {
  const now = new Date();
  const reported = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return { reported, isSpoofed: Math.abs(offsetOf(reported, now) + now.getTimezoneOffset()) > 1 };
}
