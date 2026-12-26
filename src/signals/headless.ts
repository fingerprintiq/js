import type { FrameWindow } from "../frame";

type Globals = Record<string, unknown> & { console: Console; Error: ErrorConstructor };

const chromeMajor = () => Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0);
/** Desktop Chrome and close relatives. Android, webviews and Edge lack some of the parts below by design. */
const claimsDesktopChrome = () => chromeMajor() > 0 && !/Edg|Android|Mobile/.test(navigator.userAgent);
/** In a sandboxed page we get no frame of our own. */
const isPageItself = (frame: Globals) => (frame as unknown) === window;
const isFirefox = () => navigator.userAgent.includes("Firefox/");

/** JavaScript features and the Chrome version that brought them (MDN browser-compat-data). */
const FEATURES: Array<[since: number, exists: (globals: any) => unknown]> = [
  [92, (g) => g.Array.prototype.at],
  [97, (g) => g.Array.prototype.findLast],
  [110, (g) => g.Array.prototype.toSorted],
  [117, (g) => g.Object.groupBy],
  [122, (g) => g.Set.prototype.union],
  [128, (g) => g.Promise.try],
  [135, (g) => g.Float16Array],
  [140, (g) => g.Uint8Array.fromBase64],
  [145, (g) => g.Map.prototype.getOrInsert],
  [153, (g) => g.Iterator.zip],
];

/** Ordinary builds stay within a few versions of the table, so one odd feature proves nothing. */
function versionContradictsFeatures(frame: Globals): boolean {
  const major = chromeMajor();
  // The frame has no polyfills. The page may.
  if (!major || isPageItself(frame)) return false;
  const odd = FEATURES.filter(([since, exists]) => (exists(frame) ? major < since - 3 : major >= since + 10));
  return odd.length >= 2;
}

/**
 * True when a debugger listens to the console: an automation tool, or open
 * developer tools. Only then does the browser look inside a logged error.
 */
export function isDebuggerAttached(frame: Globals): boolean {
  // Everything happens in the frame, so the page's console and Error stay as they are.
  if (!chromeMajor() || isPageItself(frame)) return false;
  const { console, Error } = frame;
  let looked = false;
  const look = () => {
    looked = true;
    return "";
  };
  const error = new Error("");
  delete error.stack;
  Object.setPrototypeOf(error, Object.create(Error.prototype, { stack: { get: look } }));
  console.debug(error);
  Error.prepareStackTrace = look;
  console.debug(new Error(""));
  return looked;
}

const isElement = (value: unknown) => value instanceof Element;
const hasGlobal = (pattern: RegExp) => Object.getOwnPropertyNames(window).some((name) => pattern.test(name));

/**
 * One line per tell. Each must stay silent in ordinary Chrome, Safari and Firefox.
 * The server decides what a marker is worth.
 */
const MARKERS: Record<string, (win: Globals, frame: Globals) => unknown> = {
  webdriver: () => navigator.webdriver,
  headless_ua: () => navigator.userAgent.includes("HeadlessChrome"),

  // Things that drivers leave on the page.
  selenium: (win) => win._selenium ?? win.se_exportedFunctionSymbol,
  selenium_unwrapped: (win) => win.__selenium_unwrapped,
  chromedriver_cdc: () => hasGlobal(/^\$?cdc_\w+_/),
  webdriver_evaluate: () => "__webdriver_evaluate" in document,
  driver_evaluate: () => "__driver_evaluate" in document,
  playwright: () => hasGlobal(/^__(playwright|pwInitScripts|pw_resume|pwClock)/),
  playwright_manual: (win) => win.__pw_manual,
  puppeteer: () => hasGlobal(/^(__)?puppeteer_/),
  stagehand: () => hasGlobal(/^__stagehand/),
  nodriver: (win) => isElement(win._d) && win.css instanceof CSSStyleSheet,
  nightmare: (win) => win.__nightmare,
  phantom: (win) => win.callPhantom ?? win._phantom,
  dom_automation: (win) => win.domAutomation ?? win.domAutomationController,
  // Whole ids only: a page with the heading "Claude Agent SDK" has the id claude-agent-sdk.
  agent_claude: () => document.querySelector("#claude-agent-stop-container,#claude-agent-animation-styles"),
  agent_stagehand: () => document.querySelector('[data-stagehand-mask],[data-stagehand-style],[id^="__v3_cursor_overlay"]'),

  // Side effects of being driven.
  cdp_attached: (_, frame) => isDebuggerAttached(frame),
  emulated_viewport: () =>
    innerWidth === screen.width &&
    innerHeight === screen.height &&
    outerHeight - innerHeight > 40 &&
    !matchMedia("(display-mode: fullscreen)").matches,
  emulated_screen: (_, frame) => !isFirefox() && (frame.screen as Screen).width !== screen.width,

  // Parts of the claimed browser that are missing.
  missing_chrome_object: (win) => claimsDesktopChrome() && !win.chrome,
  chrome_without_widevine: () => widevineMissing,
  chrome_without_language_detector: () => languageDetectorMissing,
  chrome_version_mismatch: (_, frame) => versionContradictsFeatures(frame),
  no_plugins: () => claimsDesktopChrome() && navigator.pdfViewerEnabled && navigator.plugins.length === 0,
  no_languages: () => !navigator.languages?.length,
  impossible_device_memory: () => {
    const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
    return deviceMemory !== undefined && !(deviceMemory > 0 && deviceMemory <= 256);
  },
};

let widevineMissing = false;
let languageDetectorMissing = false;

/** Other browsers may ask the visitor, so only Google Chrome on a computer is asked for its parts. */
export function checkChromeParts(): void {
  const { userAgentData } = navigator as Navigator & { userAgentData?: { brands: { brand: string }[]; mobile: boolean } };
  if (!userAgentData?.brands.some(({ brand }) => brand === "Google Chrome") || userAgentData.mobile || !isSecureContext) return;
  // Asking where a policy forbids it prints an error, or says no.
  const { featurePolicy } = document as Document & { featurePolicy?: { allowsFeature: (name: string) => boolean } };
  const mayAsk = (feature: string) => featurePolicy?.allowsFeature(feature) !== false;
  if (mayAsk("encrypted-media")) void checkWidevine();
  if (mayAsk("language-detector")) void checkLanguageDetector();
}

/** Google Chrome ships with Widevine. Automation starts it without component updates, which leaves it out. */
async function checkWidevine(): Promise<void> {
  await navigator
    .requestMediaKeySystemAccess("com.widevine.alpha", [
      { initDataTypes: ["cenc"], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"', robustness: "SW_SECURE_CRYPTO" }] },
    ])
    .catch(({ name }) => {
      widevineMissing = name === "NotSupportedError";
    });
}

/**
 * Chrome 138 and later can tell which language a text is in, and says
 * "downloadable" until a page needs it. It stays so in guest and private
 * windows and under company policies. Automation switches off the service that
 * delivers models, and then the answer is "unavailable". Asking downloads nothing.
 */
async function checkLanguageDetector(): Promise<void> {
  const { LanguageDetector } = globalThis as { LanguageDetector?: { availability: () => Promise<string> } };
  // Chromebooks have it on some models only.
  if (!LanguageDetector || navigator.userAgent.includes("CrOS")) return;
  languageDetectorMissing = (await LanguageDetector.availability().catch(() => "")) === "unavailable";
}

export function findMarkers(frame: FrameWindow): string[] {
  return Object.keys(MARKERS).filter((name) => {
    try {
      return MARKERS[name]!(window as unknown as Globals, frame as unknown as Globals);
    } catch {
      return false;
    }
  });
}
