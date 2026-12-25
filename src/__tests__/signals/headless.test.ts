import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withFrame } from "../../frame";
import { findMarkers, isDebuggerAttached } from "../../signals/headless";

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
const markers = () => withFrame(findMarkers);

function onNavigator(fields: Record<string, unknown>) {
  for (const [name, value] of Object.entries(fields)) Object.defineProperty(navigator, name, { configurable: true, value });
}
/** Runs `use` with extra globals on the page. */
function withGlobals<T>(fields: Record<string, unknown>, use: () => T): T {
  Object.assign(window, fields);
  try {
    return use();
  } finally {
    for (const name of Object.keys(fields)) delete (window as unknown as Record<string, unknown>)[name];
  }
}

beforeEach(() => void vi.spyOn(console, "debug").mockImplementation(() => {}));
afterEach(() => {
  vi.restoreAllMocks();
  for (const name of ["userAgent", "pdfViewerEnabled", "plugins"]) Reflect.deleteProperty(navigator, name);
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("headless", () => {
  it("has no markers in a plain page", () => {
    expect(markers()).toEqual([]);
  });

  it.each([
    ["chromedriver_cdc", { cdc_adoQpoasnfa76pfcZLmcfl_Array: Array }],
    ["selenium", { se_exportedFunctionSymbol: Symbol() }],
    ["playwright", { __playwright__binding__: () => {} }],
    ["puppeteer", { puppeteer_binding: 1 }],
  ])("finds %s by what it leaves on the window", (marker, globals) => {
    expect(withGlobals(globals, markers)).toContain(marker);
  });

  it("finds nodriver, but not a page with variables of the same name", () => {
    const _d = document.createElement("div");
    expect(withGlobals({ _d, css: "red" }, markers)).not.toContain("nodriver");
    expect(withGlobals({ _d, css: ["a.html"] }, markers)).not.toContain("nodriver");
  });

  it("finds an AI agent by the elements it adds", () => {
    document.body.innerHTML = '<div id="claude-agent-stop-container"></div>';
    expect(markers()).toEqual(["agent_claude"]);
    document.body.innerHTML = '<h2 id="claude-agent-sdk">Claude Agent SDK</h2>';
    expect(markers()).toEqual([]);
  });

  it("asks for parts of desktop Chrome only where Chrome has them", () => {
    onNavigator({ userAgent: CHROME, pdfViewerEnabled: true, plugins: [] });
    expect(markers()).toEqual(expect.arrayContaining(["missing_chrome_object", "no_plugins"]));
    // Chrome set to download PDF files has no viewer and no plugins.
    onNavigator({ pdfViewerEnabled: false });
    expect(markers()).not.toContain("no_plugins");
    onNavigator({ userAgent: ANDROID });
    expect(markers()).not.toContain("missing_chrome_object");
  });
});

describe("isDebuggerAttached", () => {
  const frame = (debug: (error: Error) => void) =>
    ({ console: { debug }, Error: class extends Error {} }) as unknown as Parameters<typeof isDebuggerAttached>[0];

  it("is true only when something reads the logged error", () => {
    onNavigator({ userAgent: CHROME });
    expect(isDebuggerAttached(frame((error) => void error.stack))).toBe(true);
    expect(isDebuggerAttached(frame(() => {}))).toBe(false);
  });

  it("does not ask in other browsers", () => {
    expect(isDebuggerAttached(frame((error) => void error.stack))).toBe(false);
  });
});
