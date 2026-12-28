// Node 25 and later have a localStorage of their own, which does not work without a file.
// It hides the one of the test browser, so put that one back.
const { window } = (globalThis as unknown as { jsdom: { window: Window } }).jsdom;
for (const name of ["localStorage", "sessionStorage"] as const) {
  Object.defineProperty(globalThis, name, { value: window[name], configurable: true, writable: true });
}
