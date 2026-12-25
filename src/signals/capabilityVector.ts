import type { CapabilityVectorSignal } from "../types";
import { sha256 } from "../hash";

export async function collectCapabilityVector(): Promise<CapabilityVectorSignal> {
  const nav = navigator as unknown as Record<string, unknown> & { keyboard?: { getLayoutMap?: unknown }; userAgentData?: { getHighEntropyValues?: unknown } };
  const globals = globalThis as unknown as Record<string, unknown>;
  const plugins = Array.from(navigator.plugins ?? [], (plugin) => plugin.name.trim().toLowerCase()).sort();
  const hasPdfPlugin = plugins.some((name) => name.includes("pdf"));
  const optional = (name: string) => (name in nav ? Boolean(nav[name]) : null);
  const pdfViewerEnabled = optional("pdfViewerEnabled");
  // The standard ties the two together: a viewer means five fixed plugins, no viewer means none.
  const suspiciousFlags = pdfViewerEnabled !== null && pdfViewerEnabled !== hasPdfPlugin ? ["pdf_viewer_mismatch"] : [];

  const facts = {
    pdfViewerEnabled,
    globalPrivacyControl: optional("globalPrivacyControl"),
    hasPdfPlugin,
    pluginCount: plugins.length,
    hasWebGPU: "gpu" in nav,
    hasVirtualKeyboard: "virtualKeyboard" in nav,
    hasSpeechSynthesis: globals.speechSynthesis !== undefined,
    hasSpeechRecognition: (globals.SpeechRecognition ?? globals.webkitSpeechRecognition) !== undefined,
    hasMediaCapabilities: "mediaCapabilities" in nav,
    hasKeyboardLayoutApi: typeof nav.keyboard?.getLayoutMap === "function",
    hasBluetooth: "bluetooth" in nav,
    hasUsb: "usb" in nav,
    hasHid: "hid" in nav,
    hasSerial: "serial" in nav,
    hasHighEntropyUaHints: typeof nav.userAgentData?.getHighEntropyValues === "function",
    plugins: plugins.slice(0, 8).join(","),
    flags: suspiciousFlags.join(","),
  };
  return {
    suspiciousFlags,
    hash: await sha256(Object.entries(facts).map(([name, value]) => `${name}:${value}`).join("|")),
  };
}
