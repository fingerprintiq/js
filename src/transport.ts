/** Browsers allow 64 KB of unfinished keepalive bodies per page, shared by all scripts. */
const MAX_KEEPALIVE_BYTES = 60 * 1024;
/** A browser that refuses keepalive does so at once, before it sends anything. */
const REFUSAL_WINDOW_MS = 50;
/** Leaving the page also looks like a refusal. By now the page is gone, or `pagehide` has fired. */
const LEAVING_CHECK_MS = 100;

/**
 * fetch that the browser finishes even if the visitor leaves the page. Falls
 * back to a normal request when the browser refuses keepalive, for example
 * because other scripts used up the limit. A later failure is not retried: the
 * visit may have arrived, and would count twice.
 */
export async function fetchPastPageExit(url: string, init: RequestInit & { body: string }): Promise<Response> {
  if (new TextEncoder().encode(init.body).length > MAX_KEEPALIVE_BYTES) return fetch(url, init);
  const started = Date.now();
  let leaving = false;
  const onLeave = () => { leaving = true; };
  globalThis.addEventListener?.("pagehide", onLeave);
  try {
    return await fetch(url, { ...init, keepalive: true });
  } catch (error) {
    if (Date.now() - started > REFUSAL_WINDOW_MS) throw error;
    await new Promise((resolve) => setTimeout(resolve, LEAVING_CHECK_MS));
    if (leaving || init.signal?.aborted) throw error;
    return await fetch(url, init);
  } finally {
    globalThis.removeEventListener?.("pagehide", onLeave);
  }
}
