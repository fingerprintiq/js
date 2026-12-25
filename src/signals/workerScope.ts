import type { WebGLSignal, WorkerScopeSignal } from "../types";
import { sleep } from "../schedule";

const REPLY_LIMIT_MS = 1000;

/** Runs in the worker, so it must not use anything from this file. */
const WORKER_SCRIPT = `
const { hardwareConcurrency, platform, languages, userAgent } = navigator;
const facts = { hardwareConcurrency, platform, language: (languages || [])[0], userAgent };
facts.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
try {
  const gl = new OffscreenCanvas(1, 1).getContext("webgl");
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  facts.webglRenderer = gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  facts.webglVendor = gl.getParameter(info.UNMASKED_VENDOR_WEBGL);
} catch {}
postMessage(facts);
`;

interface TrustedTypes {
  createPolicy: (name: string, rules: { createScriptURL: (url: string) => string }) => { createScriptURL: (url: string) => string };
}

/** Sites that enforce Trusted Types must allow the policy name "fingerprintiq". */
function trusted(url: string): string {
  const { trustedTypes } = globalThis as { trustedTypes?: TrustedTypes };
  return trustedTypes?.createPolicy("fingerprintiq", { createScriptURL: (value) => value }).createScriptURL(url) ?? url;
}

async function askWorker(): Promise<Record<string, unknown> | null> {
  const url = URL.createObjectURL(new Blob([WORKER_SCRIPT], { type: "application/javascript" }));
  let worker: Worker | undefined;
  try {
    worker = new Worker(trusted(url));
    const reply = new Promise<Record<string, unknown> | null>((resolve) => {
      worker!.onmessage = (event) => resolve(event.data);
      worker!.onerror = (event) => {
        event.preventDefault();
        resolve(null);
      };
    });
    return await Promise.race([reply, sleep(REPLY_LIMIT_MS).then(() => null)]);
  } finally {
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}

/** Tools that fake a device often forget that workers have a navigator too. */
export async function collectWorkerScope(
  webgl: () => Promise<WebGLSignal | null>,
): Promise<WorkerScopeSignal | null> {
  const facts = await askWorker();
  if (!facts) return null;
  const graphics = await webgl();
  const { hardwareConcurrency, platform, languages, userAgent, maxTouchPoints } = navigator;
  const page: Record<string, unknown> = {
    hardwareConcurrency,
    platform,
    userAgent,
    // Only the first: Chrome gives workers a shorter list.
    language: languages?.[0],
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    webglRenderer: graphics?.renderer,
    webglVendor: graphics?.vendor,
  };
  // An iPad that asks for desktop sites calls itself a Mac on the page only.
  const isDesktopModeIpad = platform === "MacIntel" && maxTouchPoints > 1 && /^iP/.test(String(facts.platform));
  const names = Object.keys(page).filter(
    (name) => page[name] && facts[name] && page[name] !== facts[name] && !(name === "platform" && isDesktopModeIpad),
  );
  return {
    // The name the server already knows.
    mismatches: names.map((name) => (name === "language" ? "languages" : name)),
    workerNavigator: Object.fromEntries(names.map((name) => [name, String(facts[name])])),
  };
}
