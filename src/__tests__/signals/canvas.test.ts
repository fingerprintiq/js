import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alteredPixels, collectCanvas } from "../../signals/canvas";
import { collectResistance } from "../../signals/resistance";

/** A canvas that remembers one-pixel fills. `read` can change what comes back. */
function stubCanvas(read: (colour: number[]) => number[] = (colour) => colour, png = () => "data:png") {
  const pixels = new Map<string, number[]>();
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key) {
      if (key === "fillRect") {
        return (x: number, y: number) => {
          const match = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(String(target.fillStyle));
          if (match) pixels.set(`${x},${y}`, match.slice(1).map(Number));
        };
      }
      if (key === "getImageData") {
        return (_x: number, _y: number, width: number, height: number) => {
          const data = new Uint8ClampedArray(width * height * 4);
          for (const [at, colour] of pixels) {
            const [x, y] = at.split(",").map(Number) as [number, number];
            data.set(read(colour), (y * width + x) * 4);
          }
          return { data };
        };
      }
      if (key === "createLinearGradient") return () => ({ addColorStop() {} });
      return target[key as string] ?? (() => {});
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(png);
}

afterEach(() => vi.restoreAllMocks());

describe("canvas", () => {
  it("finds no noise when every colour comes back as painted", async () => {
    stubCanvas();
    expect(await collectCanvas(Promise.resolve())).toMatchObject({ noise: false, isFarbled: false });
  });

  it("finds noise when one channel is off by one", async () => {
    stubCanvas(([r, g, b]) => [r! ^ 1, g!, b!]);
    expect(alteredPixels()).toMatchObject({ altered: 256, random: 0 });
    expect(await collectCanvas(Promise.resolve())).toMatchObject({ noise: true, isFarbled: true });
  });

  it("finds noise when the same canvas exports two different images", async () => {
    let n = 0;
    stubCanvas(undefined, () => `data:png,${n++}`);
    expect((await collectCanvas(Promise.resolve()))?.noise).toBe(true);
  });

  it("hashes the image and the pixels separately", async () => {
    stubCanvas();
    const signal = await collectCanvas(Promise.resolve());
    expect(signal?.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(signal?.pixelHash).toMatch(/^[a-f0-9]{64}$/);
    expect(signal?.pixelHash).not.toBe(signal?.hash);
  });
});

describe("random canvas in Firefox", () => {
  const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0";
  const other = (colour: number[]) => colour.map((channel) => (channel + 97) & 255);
  let n = 0;
  const changing = () => `data:png,${n++}`;
  const onClock = (now: () => number) => vi.spyOn(performance, "now").mockImplementation(now);
  beforeEach(() => void vi.spyOn(navigator, "userAgent", "get").mockReturnValue(FIREFOX));

  it("is a sign of its own while the clock runs as usual", async () => {
    stubCanvas(other, changing);
    onClock(() => 1003.3);
    expect(await collectResistance()).toEqual({ browser: null, randomCanvas: true });
  });

  it("belongs to Firefox's own protection when the clock is slowed down too", async () => {
    stubCanvas(other, changing);
    onClock(() => 1000);
    vi.stubGlobal("RTCPeerConnection", class {});
    expect(await collectResistance()).toEqual({ browser: "firefox-rfp" });
    vi.unstubAllGlobals();
  });

  it("is not what privacy extensions do: they move colours by one step, or paint everything white", async () => {
    onClock(() => 1003.3);
    stubCanvas((colour) => colour.map((channel) => channel ^ 1), changing);
    expect(await collectResistance()).toEqual({ browser: null });
    stubCanvas(() => [255, 255, 255]);
    expect(await collectResistance()).toEqual({ browser: null });
  });
});
