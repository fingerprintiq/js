import type { BehavioralRiskSignal } from "../types";

/** Below this, there is too little to judge. */
export const ENOUGH_BEHAVIOR_MS = 5000;
const TURN = Math.PI / 6;

type Counts = Pick<
  BehavioralRiskSignal,
  | "pointerMoveCount" | "pointerDistancePx" | "pointerDirectionChanges" | "clickCount" | "scrollEventCount"
  | "keyEventCount" | "inputEventCount" | "shortClickCount" | "jumpClickCount" | "weightlessClickCount" | "shortKeyCount" | "keylessInputCount"
>;

interface Point {
  x: number;
  y: number;
  at: number;
}

/** Sums over what the visitor does. No positions, keys or text leave this class. */
export class BehaviorTracker {
  private readonly startedAt = performance.now();
  private readonly counts: Counts = {
    pointerMoveCount: 0, pointerDistancePx: 0, pointerDirectionChanges: 0, clickCount: 0, scrollEventCount: 0,
    keyEventCount: 0, inputEventCount: 0, shortClickCount: 0, jumpClickCount: 0, weightlessClickCount: 0, shortKeyCount: 0, keylessInputCount: 0,
  };
  private firstMove: Point | null = null;
  private lastMove: Point | null = null;
  private lastAngle: number | null = null;
  private lastPress: Point | null = null;
  private movesSincePress = 0;
  private firstKeyAt = 0;
  private lastKeyAt = -Infinity;
  private readonly keysDown = new Map<string, number>();

  get elapsedMs(): number {
    return Math.round(performance.now() - this.startedAt);
  }

  listen(): void {
    const handle = (event: Event) => this.handle(event);
    for (const type of ["pointermove", "pointerdown", "pointerup", "click", "scroll", "keydown", "keyup", "input"]) {
      window.addEventListener(type, handle, { passive: true, capture: true });
    }
  }

  handle(event: Event): void {
    // The page's own scripts send events too.
    if (!event.isTrusted) return;
    switch (event.type) {
      case "pointermove": return this.move(event as PointerEvent);
      case "pointerdown": return this.press(event as PointerEvent);
      case "pointerup": return this.release(event as PointerEvent);
      case "keydown": return this.keyDown(event as KeyboardEvent);
      case "keyup": return this.keyUp(event as KeyboardEvent);
      case "input": return this.input(event as InputEvent);
      case "click": this.counts.clickCount++; return;
      case "scroll": this.counts.scrollEventCount++; return;
    }
  }

  private move(event: PointerEvent): void {
    const point = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    this.counts.pointerMoveCount++;
    // One event can stand for several moves.
    this.movesSincePress += event.getCoalescedEvents?.().length || 1;
    if (this.lastMove) {
      const dx = point.x - this.lastMove.x;
      const dy = point.y - this.lastMove.y;
      this.counts.pointerDistancePx += Math.hypot(dx, dy);
      if (dx || dy) {
        const angle = Math.atan2(dy, dx);
        const turn = Math.abs(angle - (this.lastAngle ?? angle));
        if (Math.min(turn, 2 * Math.PI - turn) > TURN) this.counts.pointerDirectionChanges++;
        this.lastAngle = angle;
      }
    }
    this.firstMove ??= point;
    this.lastMove = point;
  }

  private press(event: PointerEvent): void {
    // Fingers and pens tap without moving first.
    if (event.pointerType !== "mouse") return;
    const press = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    const { lastPress } = this;
    if (lastPress && this.movesSincePress < 3 && Math.hypot(press.x - lastPress.x, press.y - lastPress.y) > 100) {
      this.counts.jumpClickCount++;
    }
    // A mouse has no pressure sensor, so browsers must report 0.5 while a button is down.
    if (event.pressure === 0) this.counts.weightlessClickCount++;
    this.lastPress = press;
    this.movesSincePress = 0;
  }

  private release(event: PointerEvent): void {
    if (event.pointerType === "mouse" && this.lastPress && event.timeStamp - this.lastPress.at < 5) this.counts.shortClickCount++;
  }

  private keyDown(event: KeyboardEvent): void {
    this.lastKeyAt = event.timeStamp;
    // Holding a key down repeats it.
    if (event.repeat) return;
    this.counts.keyEventCount++;
    this.firstKeyAt ||= event.timeStamp;
    this.keysDown.set(event.code, event.timeStamp);
  }

  private keyUp(event: KeyboardEvent): void {
    const downAt = this.keysDown.get(event.code);
    this.keysDown.delete(event.code);
    if (downAt !== undefined && event.timeStamp - downAt < 3) this.counts.shortKeyCount++;
  }

  private input(event: InputEvent): void {
    this.counts.inputEventCount++;
    // Pasting, autofill, dictation and input methods report other types or longer text.
    const isTyped = event.inputType === "insertText" && event.data?.length === 1 && !event.isComposing;
    if (isTyped && event.timeStamp - this.lastKeyAt > 1000) this.counts.keylessInputCount++;
  }

  snapshot(): BehavioralRiskSignal {
    const { counts, elapsedMs, firstMove, lastMove } = this;
    const totalEventCount =
      counts.pointerMoveCount + counts.clickCount + counts.scrollEventCount + counts.keyEventCount + counts.inputEventCount;
    const pointerStraightness =
      firstMove && lastMove && counts.pointerDistancePx > 0
        ? Math.min(1, Math.hypot(lastMove.x - firstMove.x, lastMove.y - firstMove.y) / counts.pointerDistancePx)
        : null;
    const meanPointerIntervalMs =
      firstMove && lastMove && counts.pointerMoveCount > 1 ? (lastMove.at - firstMove.at) / (counts.pointerMoveCount - 1) : null;
    const meanKeyIntervalMs = counts.keyEventCount > 1 ? (this.lastKeyAt - this.firstKeyAt) / (counts.keyEventCount - 1) : null;

    const hasTouch = navigator.maxTouchPoints > 0;
    const evidence: Array<[reason: string, weight: number, found: boolean]> = [
      // These two are not enough together, because voice control clicks like this.
      ["short_clicks", 0.25, counts.shortClickCount >= 2],
      ["pointer_jumps", 0.19, counts.jumpClickCount >= 2],
      // Screen keyboards release a key at once, and barcode scanners type fast. Only software does both.
      ["short_key_presses", 0.25, !hasTouch && counts.shortKeyCount >= 5 && counts.shortKeyCount > counts.keyEventCount / 2],
      ["unusually_fast_typing", 0.22, !hasTouch && counts.keyEventCount >= 5 && meanKeyIntervalMs! < 25],
      ["text_without_keys", 0.45, !hasTouch && counts.keylessInputCount >= 5],
      ["low_pointer_curvature", 0.12, counts.pointerMoveCount >= 20 && pointerStraightness! > 0.995 && counts.pointerDirectionChanges === 0],
    ];
    const isJudged = elapsedMs >= 750 && totalEventCount >= 2;
    const found = isJudged ? evidence.filter(([, , isFound]) => isFound) : [];
    const riskScore = Number(found.reduce((sum, [, weight]) => sum + weight, 0).toFixed(2));
    const classification = !isJudged
      ? "insufficient_data"
      : riskScore >= 0.45 && totalEventCount >= 5
        ? "synthetic_like"
        : totalEventCount < 4
          ? "low_interaction"
          : "human_like";

    return {
      ...counts,
      pointerDistancePx: Math.round(counts.pointerDistancePx),
      elapsedMs,
      totalEventCount,
      pointerStraightness: round(pointerStraightness),
      meanPointerIntervalMs: round(meanPointerIntervalMs),
      meanKeyIntervalMs: round(meanKeyIntervalMs),
      classification,
      riskScore,
      reasons: found.map(([reason]) => reason),
    };
  }
}

const round = (value: number | null) => (value === null ? null : Number(value.toFixed(3)));

let tracker: BehaviorTracker | null = null;

/** One set of listeners per page, started with the first client. */
export function trackBehavior(): BehaviorTracker {
  if (!tracker) {
    tracker = new BehaviorTracker();
    tracker.listen();
  }
  return tracker;
}
