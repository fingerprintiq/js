import type { GeometryVectorSignal } from "../types";

/** Zooming out makes the page wider than its window, by exactly one of these. */
const ZOOM_LEVELS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9];

function isZoomedOut(inner: number, outer: number): boolean {
  return ZOOM_LEVELS.some((zoom) => Math.abs((inner * zoom) / outer - 1) < 0.02);
}

export function collectGeometryVector(): GeometryVectorSignal {
  const { innerWidth, innerHeight, outerWidth, outerHeight } = window;
  const suspiciousFlags: string[] = [];
  // On a touch screen, pinching and wide pages change these sizes too.
  if (navigator.maxTouchPoints === 0 && outerWidth > 0 && outerHeight > 0 && !isZoomedOut(innerWidth, outerWidth)) {
    if (innerWidth > outerWidth) suspiciousFlags.push("outer_width_smaller_than_inner");
    if (innerHeight > outerHeight) suspiciousFlags.push("outer_height_smaller_than_inner");
  }
  // iPads always report a portrait screen. Chromium turns both together.
  const orientation = "userAgentData" in navigator ? screen.orientation?.type : undefined;
  if (orientation && screen.width !== screen.height && orientation.startsWith("portrait") !== screen.height > screen.width) {
    suspiciousFlags.push("orientation_screen_mismatch");
  }
  return { window: { innerWidth, innerHeight, outerWidth, outerHeight }, suspiciousFlags };
}
