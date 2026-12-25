import { afterEach, describe, expect, it } from "vitest";
import { collectIntegrity } from "../../signals/integrity";

const undo: Array<() => void> = [];
function replace<T extends object>(owner: T, name: keyof T & string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(owner, name)!;
  Object.defineProperty(owner, name, { ...original, value });
  undo.push(() => Object.defineProperty(owner, name, original));
}
afterEach(() => undo.splice(0).forEach((restore) => restore()));

/** jsdom's own functions are plain JavaScript, so only the built-in ones can be judged here. */
const tampered = () => collectIntegrity(window as never).tamperedApis.filter((name) => /^(Date|Intl)/.test(name));

describe("integrity", () => {
  it("accepts built-in functions", () => {
    expect(tampered()).toEqual([]);
  });

  it("finds a replaced function", () => {
    replace(Date.prototype, "getTimezoneOffset", function getTimezoneOffset() { return 0; });
    expect(tampered()).toEqual(["Date.getTimezoneOffset"]);
  });

  it("finds a Proxy, although it prints native code", () => {
    replace(Intl.DateTimeFormat.prototype, "resolvedOptions", new Proxy(Intl.DateTimeFormat.prototype.resolvedOptions, {}));
    expect(tampered()).toEqual(["Intl.DateTimeFormat.resolvedOptions"]);
  });
});
