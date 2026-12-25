import type { IncognitoSignal } from "../types";

/**
 * Safari and Firefox give private windows no private file system. Chrome has no
 * tell left, so there the answer is null: unknown.
 */
export async function collectIncognito(): Promise<IncognitoSignal | null> {
  if ("userAgentData" in navigator || !navigator.storage?.getDirectory) return null;
  try {
    // Refused when the visitor blocks all cookies or the page is sandboxed. Then nothing works.
    void localStorage.length;
  } catch {
    return null;
  }
  try {
    await navigator.storage.getDirectory();
    return { isPrivate: false, method: "file_system" };
  } catch {
    return { isPrivate: true, method: "file_system" };
  }
}
