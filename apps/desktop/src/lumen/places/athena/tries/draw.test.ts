// What the ways to show a part are drawn by: a day leans on the ones beside it, and the two threads cross in turn.

import { describe, expect, it } from "vitest";
import { dayAfter } from "../model";
import { braidOf, hills, weekOf } from "./draw";

const numbers = (path: string) => (path.match(/-?\d+\.\d/g) ?? []).map(Number);

it("a hill is highest on the day she did most, and leans on the days beside it", () => {
  const spread = hills(Array.from({ length: 31 }, (_, i) => (i === 20 ? 12 : 0)));
  expect(spread.indexOf(Math.max(...spread))).toBe(20);
  expect(spread[19]).toBeGreaterThan(0);
  expect(spread[5]).toBe(0);
});

describe("the two threads", () => {
  it("cross as often as they should, once this one over and once the other", () => {
    const { lays, knots } = braidOf(800, 300, 4);
    expect(knots).toHaveLength(4);
    expect(lays.filter((l) => l.over).map((l) => l.whose)).toEqual(["hers", "yours", "hers", "yours"]);
    expect(numbers(lays.flatMap((l) => l.hairs).join("")).every(Number.isFinite)).toBe(true);
  });
});

it("the week of a day begins on Monday, a Sunday's too", () => {
  expect([weekOf("2026-12-28"), weekOf("2027-01-03"), weekOf(dayAfter("2027-01-03", 1))]).toEqual(["2026-12-28", "2026-12-28", "2027-01-04"]);
});
