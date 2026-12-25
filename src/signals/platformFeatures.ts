import type { PlatformFeaturesSignal } from "../types";
import { sha256 } from "../hash";

/** Alphabetical, because the hash covers them in this order. */
const FEATURES: Array<[name: string, owner: "window" | "navigator", property: string]> = [
  ["BarcodeDetector", "window", "BarcodeDetector"],
  ["Bluetooth", "navigator", "bluetooth"],
  ["ContactsManager", "navigator", "contacts"],
  ["ContentIndex", "window", "ContentIndex"],
  ["EyeDropper", "window", "EyeDropper"],
  ["FileSystemWritableFileStream", "window", "FileSystemWritableFileStream"],
  ["HID", "navigator", "hid"],
  ["PointerEvent", "window", "PointerEvent"],
  ["Serial", "navigator", "serial"],
  ["SharedWorker", "window", "SharedWorker"],
  ["showDirectoryPicker", "window", "showDirectoryPicker"],
  ["showOpenFilePicker", "window", "showOpenFilePicker"],
  ["TouchEvent", "window", "TouchEvent"],
  ["USB", "navigator", "usb"],
  ["WakeLock", "navigator", "wakeLock"],
];

export async function collectPlatformFeatures(): Promise<PlatformFeaturesSignal> {
  const owners = { window, navigator } as unknown as Record<string, Record<string, unknown>>;
  const facts = FEATURES.map(([name, owner, property]) => `${name}:${owners[owner]![property] !== undefined}`);
  return { hash: await sha256(facts.join("|")) };
}
