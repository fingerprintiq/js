import type { CssStyleSignal } from "../types";
import type { FrameWindow } from "../frame";
import { sha256 } from "../hash";

const SYSTEM_COLORS = [
  "ActiveText", "ButtonBorder", "ButtonFace", "ButtonText", "Canvas", "CanvasText",
  "Field", "FieldText", "GrayText", "Highlight", "HighlightText", "LinkText",
  "Mark", "MarkText", "SelectedItem", "SelectedItemText", "VisitedText",
  "AccentColor", "AccentColorText",
];
const SYSTEM_FONTS = ["caption", "icon", "menu", "message-box", "small-caption", "status-bar"];

export async function collectCssStyle(frame: FrameWindow): Promise<CssStyleSignal> {
  const { body, documentElement } = frame.document;
  const propertyCount = frame.getComputedStyle(documentElement).length;
  const element = frame.document.createElement("div");
  body.append(element);
  const style = frame.getComputedStyle(element);
  const read = (property: "color" | "font", values: string[]) =>
    values
      .map((value) => {
        element.style[property] = value;
        return `${value}:${style[property]}`;
      })
      .join("|");
  const colors = read("color", SYSTEM_COLORS);
  const fonts = read("font", SYSTEM_FONTS);
  element.remove();

  const [systemColorHash, systemFontHash] = await Promise.all([sha256(colors), sha256(fonts)]);
  return {
    propertyCount,
    systemColorHash,
    systemFontHash,
    hash: await sha256(`${propertyCount}|${systemColorHash}|${systemFontHash}`),
  };
}
