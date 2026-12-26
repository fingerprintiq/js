import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withFrame } from "../../frame";
import { checkChromeParts, findMarkers, isDebuggerAttached } from "../../signals/headless";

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
  for (const name of ["userAgent", "userAgentData", "pdfViewerEnabled", "plugins"]) Reflect.deleteProperty(navigator, name);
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

describe("checkChromeParts", () => {
  /** What the page finds after it asked a Chrome with this answer. */
  async function ask(answer: string, { brand = "Google Chrome", mobile = false, userAgent = CHROME, allowed = true } = {}) {
    const availability = vi.fn(async () => answer);
    onNavigator({ userAgent, userAgentData: { brands: [{ brand }], mobile } });
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("LanguageDetector", { availability });
    Object.defineProperty(document, "featurePolicy", {
      configurable: true, value: { allowsFeature: (name: string) => name === "language-detector" && allowed },
    });
    checkChromeParts();
    await new Promise((done) => setTimeout(done));
    return { asked: availability.mock.calls.length > 0, missing: markers().includes("chrome_without_language_detector") };
  }
  afterEach(() => void Reflect.deleteProperty(document, "featurePolicy"));

  it("finds a Chrome that cannot get its language detector", async () => {
    expect(await ask("unavailable")).toEqual({ asked: true, missing: true });
    for (const answer of ["downloadable", "downloading", "available"]) {
      expect(await ask(answer), answer).toEqual({ asked: true, missing: false });
    }
  });

  it("does not ask where the answer means something else", async () => {
    const elsewhere = [
      { brand: "Microsoft Edge" }, { mobile: true }, { allowed: false }, { userAgent: CHROME.replace("Macintosh", "X11; CrOS x86_64 14541.0.0") },
    ];
    for (const place of elsewhere) expect(await ask("unavailable", place), JSON.stringify(place)).toEqual({ asked: false, missing: false });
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
