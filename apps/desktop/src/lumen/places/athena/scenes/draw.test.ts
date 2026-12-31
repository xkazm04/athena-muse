// What the four pictures are drawn by: the same life is the same picture, a full one stays inside its frame, and an empty one
// is a picture too.

import { describe, expect, it } from "vitest";
import { type Day, dayAfter, emptyDay } from "../model";
import { braidOf, gardenOf, HEAD_MOST, HEAD_PLACES, HEAD_ROUND, hills, inside, joinsOf, monthsOf, rangeOf, weekOf } from "./draw";

const day = (key: string, over: Partial<Day>): [string, Day] => [key, { ...emptyDay(key), ...over }];
const numbers = (path: string) => (path.match(/-?\d+\.\d/g) ?? []).map(Number);

describe("the range", () => {
  it("has the last months up to today's, over the turn of a year, each with its days", () => {
    const months = monthsOf(new Map([day("2027-01-02", { did: 4, page: { day: "2027-01-02", page: "", at: "" } as never })]), "2027-01-15", 3);
    expect(months.map((m) => [m.key, m.did.length])).toEqual([["2026-11", 30], ["2026-12", 31], ["2027-01", 31]]);
    expect(months[2]).toMatchObject({ pages: [1] });
    expect(months[2]!.did[1]).toBe(4);
  });

  it("rises where she did much, and has today's light on the nearest line", () => {
    const did = Array.from({ length: 31 }, (_, i) => (i === 20 ? 12 : 0));
    const spread = hills(did);
    expect(spread.indexOf(Math.max(...spread))).toBe(20);
    const { ridges, now } = rangeOf([{ key: "2026-11", did: did.slice(1), pages: [] }, { key: "2026-12", did, pages: [20] }], "2026-12-21", 800, 400);
    expect(ridges.map((r) => r.near)).toEqual([0, 1]);
    expect(ridges[1]!.lights).toEqual([now]);
    expect(numbers(ridges[1]!.line).every(Number.isFinite)).toBe(true);
  });

  it("is a land without her too", () => {
    const { ridges } = rangeOf(monthsOf(new Map(), "2026-12-28", 6), "2026-12-28", 800, 400);
    expect(ridges).toHaveLength(6);
    expect(numbers(ridges.map((r) => r.line).join("")).every(Number.isFinite)).toBe(true);
  });
});

describe("the garden", () => {
  it("has a plant with a light for each thing, thirteen at most, and a shoot where nothing is kept yet", () => {
    const plants = gardenOf([{ id: "a", n: 2 }, { id: "b", n: 400 }, { id: "c", n: 0 }], 600, 300, 280);
    expect(plants.map((p) => [p.id, p.bare, p.lights.length])).toEqual([["c", true, 0], ["b", false, 13], ["a", false, 2]]);
    expect(plants.flatMap((p) => p.lights).every(([x, y]) => x > 0 && x < 600 && y > 0 && y < 300)).toBe(true);
    // of sixty the fullest are plants, and the others low
    const many = gardenOf(Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, n: i + 1 })), 600, 300, 280);
    expect(many.filter((p) => !p.bare)).toHaveLength(11);
    expect(many.find((p) => p.id === "p59")!.bare).toBe(false);
    // a first evening has grass, and no light in it
    const empty = gardenOf([], 600, 300, 280);
    expect(empty.length).toBeGreaterThan(5);
    expect(empty.every((p) => p.bare && !p.lights.length)).toBe(true);
  });
});

describe("the head", () => {
  it("has its places in it and apart, the same ones every time, and each is joined to one before it", () => {
    expect(HEAD_PLACES.length).toBeGreaterThan(80);
    expect(HEAD_PLACES.length).toBeLessThanOrEqual(HEAD_MOST);
    expect(HEAD_PLACES.every((p) => inside(p, HEAD_ROUND))).toBe(true);
    expect(joinsOf(HEAD_PLACES.slice(0, 2))).toEqual([[HEAD_PLACES[1], HEAD_PLACES[0]]]);
    expect(joinsOf([])).toEqual([]);
  });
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
