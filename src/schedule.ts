/** Long enough to get something done, short enough that nobody notices. */
const SLICE_MS = 8;
let sliceEnd = 0;

function nextTask(): Promise<void> {
  const { scheduler } = globalThis as { scheduler?: { yield?: () => Promise<void> } };
  if (scheduler?.yield) return scheduler.yield();
  // setTimeout would add 4 ms to every step.
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });
}

/** Safari cannot tell us when it is idle, so there the page gets a short pause. */
function nextIdle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => resolve(), { timeout: 100 });
    else setTimeout(resolve, 10);
  });
}

/** Does nothing until we have held the main thread for a while. */
const pauseWith = (turn: () => Promise<void>) => async (): Promise<void> => {
  if (performance.now() < sliceEnd) return;
  await turn();
  sliceEnd = performance.now() + SLICE_MS;
};

/** Let the page do what is waiting. */
export const breathe = pauseWith(nextTask);
/** Let the page do everything it has to do. */
export const whenIdle = pauseWith(nextIdle);

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
