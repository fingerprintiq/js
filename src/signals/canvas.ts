import type { CanvasSignal } from "../types";
import { sha256 } from "../hash";

function renderScene(ctx: CanvasRenderingContext2D, { width, height }: HTMLCanvasElement): void {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#ff6b6b");
  gradient.addColorStop(0.5, "#4ecdc4");
  gradient.addColorStop(1, "#45b7d1");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#1a1a2e";
  ctx.font = "18px Arial";
  ctx.textBaseline = "top";
  ctx.fillText("FingerprintIQ \u{1F9E0} Cwm fjord veg balks nth pyx quiz", 2, 2);

  ctx.font = "14px 'Times New Roman'";
  ctx.fillText("\u00E9\u00E8\u00EA\u00EB \u00FC\u00F9 \u00E7\u00E0 \u4E16\u754C \u0410\u0411\u0412", 4, 28);

  ctx.beginPath();
  ctx.arc(80, 80, 30, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 107, 107, 0.7)";
  ctx.fill();
  ctx.closePath();

  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = "rgba(78, 205, 196, 0.5)";
  ctx.fillRect(50, 50, 100, 60);
  ctx.globalCompositeOperation = "source-over";

  ctx.font = "12px sans-serif";
  ctx.fillStyle = "#000";
  ctx.fillText("\u{1F600}\u{1F680}\u{1F308}\u{1F3B5}", 180, 80);
}

const PATCH = 16;

/**
 * How many of 256 solid pixels come back in another colour, and how many in
 * a completely different one. An untouched browser returns every one as it was
 * painted. Privacy extensions move colours by a step or so.
 */
export function alteredPixels(): { altered: number; random: number; unstable: boolean } {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PATCH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { altered: 0, random: 0, unstable: false };
  // Many colours, because some browsers leave plain canvases alone.
  const colours = Array.from({ length: PATCH * PATCH }, (_, i) => [(i * 37) & 255, (i * 91) & 255, (i * 151) & 255]);
  colours.forEach((colour, i) => {
    ctx.fillStyle = `rgb(${colour})`;
    ctx.fillRect(i % PATCH, Math.floor(i / PATCH), 1, 1);
  });
  const pixels = ctx.getImageData(0, 0, PATCH, PATCH).data;
  const movedBy = (min: number) =>
    colours.filter((colour, i) => colour.some((channel, k) => Math.abs(pixels[i * 4 + k] - channel) >= min)).length;
  return {
    altered: movedBy(1),
    random: movedBy(16),
    unstable: canvas.toDataURL() !== canvas.toDataURL(),
  };
}

/** Safari paints in another process, and reading too early waits for it. So read `later`. */
export async function collectCanvas(later: Promise<unknown>): Promise<CanvasSignal | null> {
  const canvas = document.createElement("canvas");
  canvas.width = 300;
  canvas.height = 150;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  renderScene(ctx, canvas);
  await later;
  const png = canvas.toDataURL("image/png");
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { altered, unstable } = alteredPixels();
  const noise = altered > 0 || unstable;
  const [hash, pixelHash] = await Promise.all([sha256(png), sha256(data)]);
  return { hash, pixelHash, noise, isFarbled: noise };
}
