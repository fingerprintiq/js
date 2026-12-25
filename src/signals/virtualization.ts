import type { VirtualizationSignal, WebGLSignal } from "../types";

const VM_RENDERERS = ["swiftshader", "llvmpipe", "virtualbox", "vmware", "parallels", "microsoft basic render", "hyper-v", "qemu"];
const VM_SCREENS = ["1024x768", "800x600"];

export function collectVirtualization(webgl: WebGLSignal | null): VirtualizationSignal {
  const graphics = `${webgl?.renderer} ${webgl?.vendor}`.toLowerCase();
  const size = `${screen.width}x${screen.height}`;
  const { hardwareConcurrency, deviceMemory } = navigator as Navigator & { deviceMemory?: number };

  const indicators: string[] = [];
  const renderer = VM_RENDERERS.find((name) => graphics.includes(name));
  if (renderer) indicators.push(`vm_renderer:${renderer}`);
  if (hardwareConcurrency === 1 && deviceMemory !== undefined && deviceMemory <= 2) indicators.push("low_hw_specs");
  if (window.devicePixelRatio === 1 && VM_SCREENS.includes(size)) indicators.push(`vm_screen_resolution:${size}`);
  const vmDetected = indicators.length >= 2;

  // Pixel 8 has 9 cores and Galaxy S24 has 10. Chrome on Android never reports more than 8 GB.
  const isPhone = /Android|iPhone/.test(navigator.userAgent);
  const emulator = [
    /android emulator|goldfish|ranchu/.test(graphics) && "emulator_renderer",
    isPhone && (hardwareConcurrency > 10 || (deviceMemory ?? 0) > 8) && "mobile_ua_desktop_specs",
  ].filter((indicator) => indicator !== false);
  const emulatorDetected = emulator.length > 0;
  indicators.push(...emulator);

  const confidence = emulatorDetected || indicators.length >= 3 ? "high" : vmDetected ? "medium" : "low";
  return { vmDetected, emulatorDetected, indicators, confidence };
}
