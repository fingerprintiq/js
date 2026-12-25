/**
 * Opt-in storage for the signed visitor token, in the customer's own origin.
 * Nothing here runs unless the site sets `persistence: "storage"`.
 */
const KEY = "fiq_vid";
/** 400 days, the longest a browser will keep a cookie. */
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

/** Tokens belong to one project, so two keys on one page must not share a slot. */
const slot = (apiKey: string) => `${KEY}_${apiKey.slice(-8).replace(/[^\w-]/g, "")}`;

const secure = () => (typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "");

export function readVisitorToken(apiKey: string): string | null {
  const name = slot(apiKey);
  try {
    const stored = localStorage.getItem(name);
    if (stored) return stored;
  } catch { /* storage blocked */ }
  try {
    const pair = document.cookie.split("; ").find((entry) => entry.startsWith(`${name}=`));
    return pair ? pair.slice(name.length + 1) || null : null;
  } catch {
    return null;
  }
}

/** `hasCookie`: the site's own server has just set it. Safari keeps that one for longer, until a script touches it. */
export function writeVisitorToken(apiKey: string, token: string, hasCookie = false): void {
  const name = slot(apiKey);
  try {
    localStorage.setItem(name, token);
  } catch { /* storage blocked */ }
  if (hasCookie) return;
  try {
    document.cookie = `${name}=${token}; Max-Age=${MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure()}`;
  } catch { /* cookies blocked */ }
}

export function clearVisitorToken(apiKey: string): void {
  const name = slot(apiKey);
  try {
    localStorage.removeItem(name);
  } catch { /* storage blocked */ }
  try {
    document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax${secure()}`;
  } catch { /* cookies blocked */ }
}
