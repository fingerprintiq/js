import type { FontSignal } from "../types";
import { withFrame } from "../frame";

const TEST_FONTS = [
  "Arial", "Arial Black", "Calibri", "Cambria", "Comic Sans MS", "Consolas",
  "Courier New", "Georgia", "Helvetica", "Helvetica Neue", "Impact",
  "Lucida Console", "Lucida Sans Unicode", "Microsoft Sans Serif",
  "Palatino Linotype", "Segoe UI", "Tahoma", "Times New Roman", "Trebuchet MS",
  "Verdana", "Monaco", "Menlo", "SF Pro", "SF Mono", "Roboto", "Noto Sans",
  "Ubuntu", "Cantarell", "DejaVu Sans", "Liberation Sans", "Fira Code",
  "Source Code Pro", "Droid Sans", "Open Sans", "Lato", "Montserrat",
  "Gill Sans", "Futura", "Optima", "Baskerville", "Garamond",
  "Century Gothic", "Franklin Gothic Medium", "Rockwell", "Copperplate",
  "Papyrus", "Brush Script MT",
  "SimHei", "SimSun", "MS Gothic", "MS Mincho", "Malgun Gothic",
  "Yu Gothic", "Meiryo", "Apple SD Gothic Neo", "Nanum Gothic",
  "Arabic Typesetting", "Nirmala UI", "Mangal",
];
/** A font cannot be as wide as both, so two are enough. */
const FALLBACKS = ["monospace", "serif"];
const BATCH = 16;

/** Lay out all families at once, then read all widths: one layout per call. */
function measureWidths(families: string[]): number[] {
  return withFrame(({ document: { body }, document }) => {
    const spans = families.map((family) => {
      const span = document.createElement("span");
      span.style.cssText = "position:absolute;white-space:nowrap;font-size:72px";
      span.style.fontFamily = family;
      span.textContent = "mmmmmmmmmmlli1WWWWW";
      return span;
    });
    body.append(...spans);
    return spans.map((span) => span.getBoundingClientRect().width);
  });
}

/** Looking up a font that is not installed is slow, so the page gets a turn after each batch. */
export async function collectFonts(pause: () => Promise<void>): Promise<FontSignal> {
  const plain = measureWidths(FALLBACKS);
  const detected: string[] = [];
  for (let i = 0; i < TEST_FONTS.length; i += BATCH) {
    await pause();
    const batch = TEST_FONTS.slice(i, i + BATCH);
    const widths = measureWidths(batch.flatMap((font) => FALLBACKS.map((fallback) => `'${font}',${fallback}`)));
    detected.push(...batch.filter((_, f) => plain.some((width, k) => widths[f * FALLBACKS.length + k] !== width)));
  }
  return { detected, count: detected.length };
}
