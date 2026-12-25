import type { MathSignal } from "../types";
import { sha256 } from "../hash";

const X = 0.123456789;
const Y = 0.987654321;

export async function collectMath(): Promise<MathSignal> {
  const values = [
    Math.acos(X), Math.asin(X), Math.atan(X), Math.atan2(X, Y), Math.cos(X), Math.sin(X), Math.tan(X),
    Math.exp(X), Math.log(X), Math.sqrt(X), Math.sinh(X), Math.cosh(X), Math.tanh(X), Math.expm1(X),
    Math.log1p(X), Math.cbrt(X), Math.hypot(X, Y), Math.fround(X), Math.clz32(X), Math.log2(X), Math.log10(X),
  ];
  return { hash: await sha256(values.join(",")) };
}
