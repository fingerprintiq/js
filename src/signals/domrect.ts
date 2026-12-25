import type { DOMRectSignal } from "../types";
import { sha256 } from "../hash";

const SAMPLES = [
  ["div", "FingerprintIQ", "font-size:16px;font-family:Arial;padding:10px;display:inline-block"],
  ["span", "mmmmmmmmm", "font-size:72px;font-family:monospace"],
  ["span", "WWWWWWWWW", "font-size:72px;font-family:serif"],
  ["div", "The quick brown fox", "font-size:14px;font-family:sans-serif;width:200px;word-wrap:break-word"],
] as const;

export async function collectDOMRect(document: Document): Promise<DOMRectSignal> {
  const container = document.createElement("div");
  container.style.cssText = "position:absolute;left:-9999px;top:-9999px";
  document.body.append(container);
  // One at a time: a later sample can move an earlier one.
  const rects = SAMPLES.map(([tag, text, style]) => {
    const element = document.createElement(tag);
    element.textContent = text;
    element.style.cssText = style;
    container.append(element);
    const r = element.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height, r.top, r.right, r.bottom, r.left].join();
  });
  container.remove();
  return { hash: await sha256((await Promise.all(rects.map(sha256))).join("|")) };
}
