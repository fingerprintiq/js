/**
 * Removes secrets from the addresses customers' sites report to us: password
 * reset links, invites, sign-in callbacks, email addresses. The SDK applies it
 * before it sends them, and the server again on arrival, because older SDKs and
 * other callers do not.
 *
 * Parameter names stay, because "someone opened a reset link" is useful and the
 * token in it is not.
 */
export const MASKED = "[redacted]";

// Also one that was cut off. Every JWT starts with the encoded form of '{"'.
const JWT = /^eyJ[\w-]{5,}\.[\w.-]*$/;
const EMAIL = /^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i;
const PUBLIC_ADDRESS = /^0x[0-9a-f]{40}$/i;

/** Names whose value is never worth keeping. Compared in lowercase, letters and digits only. */
const SECRET_NAME = /passw|passcode|passphrase|secret|apikey|accesskey|privatekey|signature|credential|authorization|jwt|magiclink|samlresponse|samlrequest|email|^(?:pwd|pass|pin|otp|sig|hmac|oobcode|phone)$/;
/** Names that hold a secret or something harmless (`token=USDC`, `state=CA`), so the value decides. */
const MAYBE_SECRET_NAME = /token|session|invit|ticket|nonce|verif|confirm|reset|unsubscribe|^(?:code|state|key|auth|sid|hash|t)$/;
/** The segment after one of these is usually a one-time code. */
const SECRET_PARENT = /(?:^|[-_])(?:token|reset|invit(?:e|es|ation|ations)|verify|verification|confirm|confirmation|unsubscribe|magic|activate|activation|password)(?:[-_]|$)/i;
/** "step-2", "powerloom-v2": words, not a code. */
const SLUG = /^[a-z]+(?:[-_](?:[a-z]+|v?\d{1,4}))*$/;

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

function isRandom(value: string): boolean {
  if (SLUG.test(value) || PUBLIC_ADDRESS.test(value)) return false;
  return value.length >= 16 || (value.length >= 6 && /\d/.test(value));
}

function maskParam(pair: string): string {
  const eq = pair.indexOf("=");
  if (eq < 0) return pair;
  const name = decode(pair.slice(0, eq)).toLowerCase().replace(/[^a-z0-9]/g, "");
  const value = decode(pair.slice(eq + 1)).trim();
  if (!value) return pair;
  const secret = JWT.test(value) || EMAIL.test(value) || SECRET_NAME.test(name)
    || (MAYBE_SECRET_NAME.test(name) && isSecretValue(name, value));
  return secret ? `${pair.slice(0, eq)}=${MASKED}` : pair;
}

function isSecretValue(name: string, value: string): boolean {
  // Short codes are discount codes (`code=SAVE2026`) as often as sign-in codes.
  if (name === "code" || name === "key" || name === "state" || name === "t") {
    return /^\d{6,8}$/.test(value) ? name === "code" : value.length >= 16 && isRandom(value);
  }
  return isRandom(value);
}

/** Masks a URL path. IDs stay: only values that work as a secret or name a person go. */
export function maskPath(path: string): string {
  const segments = path.split("/");
  return segments.map((segment, i) => {
    if (segment.length < 6) return segment;
    const value = decode(segment);
    const secret = JWT.test(value) || EMAIL.test(value)
      || (i > 0 && SECRET_PARENT.test(segments[i - 1]!) && isRandom(value));
    return secret ? MASKED : segment;
  }).join("/");
}

function maskAfterHost(address: string): string {
  const q = address.indexOf("?");
  const path = q < 0 ? address : address.slice(0, q);
  const query = q < 0 ? "" : `?${address.slice(q + 1).split("&").map(maskParam).join("&")}`;
  return maskPath(path) + query;
}

/** "Why_we-built-it" is an anchor. A lone short code is a key too: "/test/abc#k3y9x2". */
function isKey(value: string, isAlone = false): boolean {
  const words = value.replace(/(^|[-_ ])[A-Z](?=[a-z])/g, (start) => start.toLowerCase()).replace(/ /g, "-");
  return (isAlone || value.length >= 16) && isRandom(words);
}

/**
 * Browsers never send what stands after the "#", so apps keep their keys there:
 * "#<key>", "#/pad/edit/<key>/", "#room=<id>,<key>". Nothing random stays,
 * whatever it is called.
 */
function maskFragment(fragment: string): string {
  const maskKeys = (part: string, isAlone?: boolean) => (part.includes(MASKED) || !decode(part).split(/[!,:;|.]/).some((value) => isKey(value, isAlone)) ? part : MASKED);
  const maskParams = (query: string) => query.split("&").map(maskParam).map((pair) => {
    const eq = pair.indexOf("=") + 1;
    return pair.slice(0, eq) + maskKeys(pair.slice(eq));
  }).join("&");
  // "#access_token=..." from sign-in callbacks, or "#/reset/abc?token=..." from hash routers.
  if (fragment.includes("=") && !fragment.includes("?")) return maskParams(fragment);
  const q = fragment.indexOf("?");
  const path = q < 0 ? fragment : fragment.slice(0, q);
  const isAlone = !path.includes("/");
  return maskPath(path).split("/").map((segment) => maskKeys(segment, isAlone)).join("/") + (q < 0 ? "" : `?${maskParams(fragment.slice(q + 1))}`);
}

/** Masks a full URL or a path with a query, and leaves everything else as it was sent. */
export function maskUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const h = url.indexOf("#");
  const address = h < 0 ? url : url.slice(0, h);
  const [, origin = "", rest = ""] = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)?([^]*)$/i.exec(address) ?? [];
  // "https://user:password@host" is a login.
  const host = origin.replace(/\/\/[^@]*@/, `//${MASKED}@`);
  return host + maskAfterHost(rest) + (h < 0 ? "" : `#${maskFragment(url.slice(h + 1))}`);
}
