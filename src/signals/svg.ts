import type { SvgSignal } from "../types";
import { sha256 } from "../hash";

const SVG = "http://www.w3.org/2000/svg";

export async function collectSvg(document: Document): Promise<SvgSignal> {
  const svg = document.createElementNS(SVG, "svg");
  svg.style.cssText = "position:absolute;left:-9999px;top:-9999px";
  const text = document.createElementNS(SVG, "text");
  text.setAttribute("font-size", "16");
  text.setAttribute("font-family", "sans-serif");
  text.textContent = "\u{1F600}\u{1F680}\u{1F308}\u{1F3B5}ABCxyz";
  svg.append(text);
  document.body.append(svg);
  const { width, height } = text.getBBox();
  const lengths = [
    width,
    height,
    text.getComputedTextLength(),
    text.getSubStringLength(0, 4),
    text.getSubStringLength(4, 3),
  ];
  svg.remove();
  return { hash: await sha256(lengths.join()) };
}
