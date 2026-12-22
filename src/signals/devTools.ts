import type { DevToolsSignal, SignalResult } from "../types";

/** Opt-in: both probes work by writing to the page's console. */
export async function collectDevTools(): Promise<SignalResult<DevToolsSignal>> {
  const start = performance.now();
  const indicators: string[] = [];

  // console.log with getter side-effect object
  // DevTools eagerly evaluates logged objects, triggering the getter
  try {
    let consoleTriggered = false;
    const element = new Image();
    Object.defineProperty(element, "id", {
      get() {
        consoleTriggered = true;
        return "devtools-detect";
      },
    });
    console.log("%c", element as unknown as string);
    if (consoleTriggered) {
      indicators.push("console_getter");
    }
  } catch { /* ignore */ }

  // Element ID getter fires when DevTools inspects DOM
  try {
    let idGetterFired = false;
    const el = document.createElement("div");
    Object.defineProperty(el, "id", {
      get() {
        idGetterFired = true;
        return "devtools-trap";
      },
      configurable: true,
    });
    console.debug(el);
    if (idGetterFired) {
      indicators.push("element_id_getter");
    }
  } catch { /* ignore */ }

  return {
    value: {
      isOpen: indicators.length >= 1,
      indicators,
    },
    duration: performance.now() - start,
  };
}
