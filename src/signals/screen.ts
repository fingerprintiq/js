import type { ScreenSignal } from "../types";

export function collectScreen(): ScreenSignal {
  const { width, height, availWidth, availHeight, colorDepth } = screen;
  const { availLeft = 0, availTop = 0 } = screen as Screen & { availLeft?: number; availTop?: number };
  const pixelRatio = window.devicePixelRatio;
  // Page zoom scales the screen size in Firefox and nowhere else. Its rounding can leave the sides a few pixels off.
  const scale = navigator.userAgent.includes("Firefox/") ? pixelRatio : 1;
  const sides = [width, height].map((side) => Math.round(side * scale)).sort((a, b) => a - b);
  return {
    width,
    height,
    availWidth,
    availHeight,
    availLeft,
    availTop,
    colorDepth,
    pixelRatio,
    panel: sides.join("x"),
  };
}
