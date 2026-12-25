export type FrameWindow = Window & typeof globalThis;

/**
 * An empty page of our own. Layout in it does not see the customer's CSS or
 * scroll position, and its built-in functions are the ones the browser shipped.
 * Use it within one task: Firefox can swap the document once it has loaded.
 */
export function withFrame<T>(use: (frame: FrameWindow) => T): T {
  const element = document.createElement("iframe");
  element.style.cssText = "position:absolute;width:300px;height:150px;border:0;visibility:hidden";
  document.documentElement.appendChild(element);
  try {
    // Null when the page itself is sandboxed.
    return use((element.contentDocument?.body ? element.contentWindow : window) as FrameWindow);
  } finally {
    element.remove();
  }
}
