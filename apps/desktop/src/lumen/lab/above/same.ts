// The lab is read anew every few seconds, and what is made of it is new each time and mostly says the same. What says the
// same stays the same thing here, so nothing is laid out, grown or drawn for it.

import { useRef } from "react";

/** Plain data that says the same: rows, records, texts and numbers. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && same(x[k], y[k]));
}
export function useSame<T>(now: T): T {
  const had = useRef(now);
  if (had.current !== now && !same(had.current, now)) had.current = now;
  return had.current;
}
