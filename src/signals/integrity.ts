import type { IntegritySignal } from "../types";
import type { FrameWindow } from "../frame";

/** How every browser prints its own functions. A Proxy around one loses the name. */
const NATIVE_SOURCE = /^function (?:get )?(\w*)\(\)\s*\{\s*\[native code\]\s*\}$/;

/** Pages have no reason to replace these. Tools that fake a device do. */
const IDENTITY_GETTERS = [
  "userAgent", "platform", "languages", "hardwareConcurrency", "deviceMemory", "webdriver", "plugins", "vendor", "userAgentData",
];

export function collectIntegrity(frame: FrameWindow): IntegritySignal {
  // The page's own Function.prototype.toString may be part of the disguise.
  const { toString } = frame.Function.prototype;
  const isNative = (fn: unknown, name: string) => NATIVE_SOURCE.exec(toString.call(fn as never))?.[1] === name;
  const tamperedApis: string[] = [];

  for (const name of IDENTITY_GETTERS) {
    const getter = Object.getOwnPropertyDescriptor(Navigator.prototype, name)?.get;
    if (Object.getOwnPropertyDescriptor(navigator, name) || (getter && !isNative(getter, name))) tamperedApis.push(`navigator.${name}.get`);
  }
  if (!isNative(Date.prototype.getTimezoneOffset, "getTimezoneOffset")) tamperedApis.push("Date.getTimezoneOffset");
  if (!isNative(Intl.DateTimeFormat.prototype.resolvedOptions, "resolvedOptions")) {
    tamperedApis.push("Intl.DateTimeFormat.resolvedOptions");
  }

  // Session recorders wrap these openly. It is a lie only when the replacement claims to be native.
  const rendering: Array<[string, { prototype: object } | undefined, string]> = [
    ["HTMLCanvasElement.toDataURL", globalThis.HTMLCanvasElement, "toDataURL"],
    ["CanvasRenderingContext2D.getImageData", globalThis.CanvasRenderingContext2D, "getImageData"],
    ["WebGLRenderingContext.getParameter", globalThis.WebGLRenderingContext, "getParameter"],
    ["WebGL2RenderingContext.getParameter", globalThis.WebGL2RenderingContext, "getParameter"],
  ];
  for (const [label, owner, name] of rendering) {
    const fn = (owner?.prototype as Record<string, unknown> | undefined)?.[name];
    if (fn && String(fn).includes("[native code]") && !isNative(fn, name)) tamperedApis.push(label);
  }

  return { tamperedApis, workerMismatch: false, lieScore: Math.min(tamperedApis.length, 10) };
}
