// The tree as numbers: the same seats as the ring's, growing from what was, cut into pieces, and what lies near a point.

import { describe, expect, it } from "vitest";
import { full, LABS } from "../testing/variants";
import { aboveOf, withAdded } from "./design";
import { gridOf, growing, nearestTo, planOf } from "./plan";
import { ALL, between, ringOf, spotAt } from "./round";
import { same } from "./same";

const design = aboveOf(full(LABS.whole));
const ring = ringOf(design);
const plan = planOf(ring);
const UNIT = { cx: 0, cy: 0, r: 1 };

describe("the tree laid out once", () => {
  it("has every place where the ring has it", () => {
    plan.ids.forEach((id, i) => {
      const p = spotAt(ring.seats.get(id)!, ring.deep, UNIT, ALL);
      expect(plan.x[i]).toBeCloseTo(p.x);
      expect(plan.y[i]).toBeCloseTo(p.y);
    });
  });
  it("grows as the ring does, and stands in the end", () => {
    const now = ringOf(withAdded(design, [{ id: "n", up: ring.areas[0]!, name: "n", text: "", state: "draft" }, { id: "n1", up: "n", name: "n1", text: "", state: "draft" }]));
    const grown = planOf(now);
    const step = growing(grown, ring);
    for (const s of [0, 0.4, 1]) {
      step(s);
      const seats = between(ring, now, s);
      grown.ids.forEach((id, i) => expect(grown.a[i]).toBeCloseTo(seats.get(id)!.a));
    }
  });
  it("is cut into pieces small enough to leave away", () => {
    const n = new Map<number, number>();
    for (const p of plan.part) n.set(p, (n.get(p) ?? 0) + 1);
    for (const [part, many] of n) if (part) expect(many).toBeLessThanOrEqual(48);
    expect(n.size).toBeLessThanOrEqual(plan.parts);
  });
  it("finds the nearest place to a point, as looking at all of them does", () => {
    const grid = gridOf(plan);
    for (let k = 0; k < 200; k++) {
      const [x, y, reach] = [Math.cos(k) * ((k % 20) / 18), Math.sin(k) * ((k % 20) / 18), 0.02 + (k % 5) * 0.02];
      let [found, least] = [-1, reach];
      for (let i = 0; i < plan.ids.length; i++) {
        const far = Math.hypot(plan.x[i]! - x, plan.y[i]! - y);
        if (far < least) [found, least] = [i, far];
      }
      expect(nearestTo(plan, grid, x, y, reach)).toBe(found);
    }
  });
});

describe("the same said again", () => {
  it("is known as the same, and what differs is not", () => {
    expect(same(design, aboveOf(full(LABS.whole)))).toBe(true);
    expect(same(design, { ...design, places: design.places.map((p, i) => (i === 5 ? { ...p, text: "else" } : p)) })).toBe(false);
    expect([same([1, 2], [1]), same(null, {}), same({ a: undefined }, {}), same([], {})]).toEqual([false, false, false, false]);
  });
});
