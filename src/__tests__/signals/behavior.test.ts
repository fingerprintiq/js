import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BehaviorTracker } from "../../signals/behavior";

let tracker: BehaviorTracker;
let at: number;

const send = (type: string, fields: object = {}) =>
  tracker.handle({ type, isTrusted: true, timeStamp: at, pointerType: "mouse", ...fields } as unknown as Event);

function click(x: number, holdMs: number, pressure = 0.5) {
  send("pointerdown", { clientX: x, clientY: 0, pressure });
  at += holdMs;
  send("pointerup", { clientX: x, clientY: 0 });
  send("click");
  at += 300;
}
function press(code: string, holdMs: number, gapMs: number) {
  send("keydown", { code });
  send("input", { inputType: "insertText", data: "x" });
  at += holdMs;
  send("keyup", { code });
  at += gapMs;
}
function wander(from: number, steps: number) {
  for (let i = 0; i < steps; i++) {
    at += 16;
    send("pointermove", { clientX: from + i * 9, clientY: Math.sin(i / 3) * 40 });
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance", "Date"], now: 0 });
  at = 1000;
  tracker = new BehaviorTracker();
  vi.advanceTimersByTime(5000);
});
afterEach(() => vi.useRealTimers());

describe("behaviour", () => {
  it("does not judge a visitor who did nothing", () => {
    expect(tracker.snapshot()).toMatchObject({ classification: "insufficient_data", totalEventCount: 0, riskScore: 0 });
  });

  it("sees a person who moves, clicks and types", () => {
    wander(0, 40);
    click(360, 90);
    wander(360, 40);
    click(720, 70);
    for (const key of ["KeyH", "KeyE", "KeyL", "KeyP", "KeyO", "KeyK"]) press(key, 80, 120);
    expect(tracker.snapshot()).toMatchObject({ classification: "human_like", riskScore: 0, reasons: [], weightlessClickCount: 0 });
  });

  it("counts clicks without the pressure that every browser gives a mouse", () => {
    click(100, 80, 0);
    click(110, 80);
    expect(tracker.snapshot()).toMatchObject({ clickCount: 2, weightlessClickCount: 1 });
  });

  it("notes clicks that take no time at places the pointer never moved to", () => {
    for (const x of [0, 300, 600, 900, 1200]) click(x, 0.1);
    expect(tracker.snapshot()).toMatchObject({
      classification: "human_like", shortClickCount: 5, jumpClickCount: 4, reasons: ["short_clicks", "pointer_jumps"],
    });
  });

  it("recognises keys that software presses", () => {
    for (let i = 0; i < 8; i++) press("KeyA", 0.5, 1);
    expect(tracker.snapshot()).toMatchObject({
      classification: "synthetic_like", reasons: ["short_key_presses", "unusually_fast_typing"],
    });
  });

  it("accepts a barcode scanner, which is fast, and a screen keyboard, which releases keys at once", () => {
    for (let i = 0; i < 12; i++) press("Digit4", 4, 4);
    expect(tracker.snapshot()).toMatchObject({ classification: "human_like", reasons: ["unusually_fast_typing"] });
    tracker = new BehaviorTracker();
    vi.advanceTimersByTime(5000);
    for (let i = 0; i < 12; i++) press("KeyA", 0, 400);
    expect(tracker.snapshot()).toMatchObject({ classification: "human_like", reasons: ["short_key_presses"] });
  });

  it("recognises typed text without any key", () => {
    for (let i = 0; i < 8; i++) {
      at += 100;
      send("input", { inputType: "insertText", data: "a" });
    }
    expect(tracker.snapshot()).toMatchObject({ keylessInputCount: 8, classification: "synthetic_like" });
  });

  it("accepts pasting, dictation and input methods", () => {
    for (let i = 0; i < 6; i++) {
      at += 1500;
      send("input", { inputType: "insertFromPaste", data: null });
      send("input", { inputType: "insertText", data: "whole words" });
      send("input", { inputType: "insertCompositionText", data: "に", isComposing: true });
    }
    expect(tracker.snapshot()).toMatchObject({ keylessInputCount: 0, reasons: [] });
  });

  it("does not hold taps against a phone", () => {
    for (const x of [0, 200, 400]) {
      send("pointerdown", { clientX: x, clientY: 0, pointerType: "touch", pressure: 0 });
      send("pointerup", { clientX: x, clientY: 0, pointerType: "touch" });
      send("click");
    }
    expect(tracker.snapshot()).toMatchObject({ shortClickCount: 0, jumpClickCount: 0, weightlessClickCount: 0, reasons: [] });
  });

  it("ignores events that scripts on the page send", () => {
    send("click", { isTrusted: false });
    expect(tracker.snapshot().totalEventCount).toBe(0);
  });

  it("does not count crossing the half turn as a change of direction", () => {
    for (let i = 0; i < 10; i++) send("pointermove", { clientX: -i * 10, clientY: i % 2 });
    expect(tracker.snapshot().pointerDirectionChanges).toBe(0);
  });
});
