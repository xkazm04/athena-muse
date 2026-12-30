// The round tree's geometry, on invented designs: who stands where, going nearer, and names that hide nothing.

import { describe, expect, it } from "vitest";
import { LABS, full } from "../testing/variants";
import { aboveOf, withAdded, type AboveDesign, type AbovePlace } from "./design";
import { ALL, around, between, eyeOn, held, nearer, outAt, ringOf, spotAt, underOf, wayOf, type Frame } from "./round";

const place = (id: string, up: string | null): AbovePlace => ({ id, up, name: id, text: "", state: "draft" });
const small: AboveDesign = { id: "s", ties: [], hues: {}, places: [place("m", null), place("a", "m"), place("a1", "a"), place("a2", "a"), place("a21", "a2"), place("b", "m")] };
const F: Frame = { cx: 500, cy: 300, r: 200 };

describe("the ring", () => {
  it("shares the circle among the ends in the order of the design, and puts a place in the middle of what hangs on it", () => {
    for (const design of [small, aboveOf(LABS.whole), aboveOf(full(LABS.whole))]) {
      const ring = ringOf(design);
      expect(ring.seats.size).toBe(design.places.length);
      const ends = design.places.filter((p) => !ring.kids.has(p.id)).map((p) => ring.seats.get(p.id)!.a);
      expect([...ends].sort((a, b) => a - b)).toEqual(ends);
      expect(new Set(ends).size).toBe(ends.length);
      for (const [id, kids] of ring.kids) {
        const [me, first, last] = [ring.seats.get(id)!, ring.seats.get(kids[0]!)!, ring.seats.get(kids.at(-1)!)!];
        expect(me.a).toBeCloseTo((first.a + last.a) / 2);
        expect([me.from, me.to]).toEqual([first.from, last.to]);
      }
    }
  });
  it("knows the area, the way to the middle and what hangs on a place", () => {
    const ring = ringOf(small);
    expect(ring.areas).toEqual(["a", "b"]);
    expect(ring.areaOf.get("a21")).toBe("a");
    expect(ring.areaOf.has("m")).toBe(false);
    expect(wayOf(ring, "a21")).toEqual(["a21", "a2", "a", "m"]);
    expect(underOf(ring, "a")).toEqual(["a", "a1", "a2", "a21"]);
  });
  it("reaches the rim however deep it is, and never past it", () => {
    for (const deep of [1, 3, 7]) expect(outAt(deep, deep)).toBe(1);
    expect(outAt(12, 7)).toBe(1);
    expect(outAt(1.5, 7)).toBeCloseTo(0.4);
  });
  it("lets a new place grow out of the one it hangs on", () => {
    const was = ringOf(small);
    const now = ringOf(withAdded(small, [place("n", "a1"), place("n1", "n")]));
    const begun = between(was, now, 0);
    expect(begun.get("n1")).toEqual(was.seats.get("a1"));
    expect(begun.get("b")).toEqual(was.seats.get("b"));
    expect(between(was, now, 1)).toBe(now.seats);
    expect(between(null, now, 0)).toBe(now.seats);
  });
});

describe("going nearer", () => {
  it("keeps the place under the pointer where it is", () => {
    const seat = ringOf(small).seats.get("a")!;
    const was = spotAt(seat, 3, F, ALL);
    const now = spotAt(seat, 3, F, nearer(ALL, F, was, 3));
    expect(now.x).toBeCloseTo(was.x);
    expect(now.y).toBeCloseTo(was.y);
  });
  it("ends with all of it in the middle, and never loses it", () => {
    expect(nearer({ x: 80, y: 10, z: 2 }, F, { x: 0, y: 0 }, 0.1)).toBe(ALL);
    expect(held({ x: 9000, y: -9000, z: 2 }, F)).toEqual({ x: 400, y: -400, z: 2 });
  });
  it("flies to places so that all of them are in the room there is", () => {
    const ring = ringOf(aboveOf(LABS.whole));
    const ids = ring.kids.get(ring.areas[0]!)!;
    const eye = eyeOn(ring, ids, F, { w: 500, h: 300 });
    expect(eye.z).toBeGreaterThan(1);
    for (const id of ids) {
      const p = spotAt(ring.seats.get(id)!, ring.deep, F, eye);
      expect(Math.abs(p.x - F.cx)).toBeLessThanOrEqual(250.01);
      expect(Math.abs(p.y - F.cy)).toBeLessThanOrEqual(150.01);
    }
    expect(eyeOn(ring, ["gone"], F, { w: 500, h: 300 })).toBe(ALL);
  });
});

describe("names round the ring", () => {
  const room = { top: 0, bottom: 600, left: 0, right: 1000 };
  const many = Array.from({ length: 24 }, (_, i) => ({ id: `n${i}`, a: (i / 24) * Math.PI * 2, w: 120 }));
  it.each([true, false])("lie in the window and never on each other (outside of the rim: %s)", (rim) => {
    const out = around(many, [], F, room, 24, rim);
    for (const left of [true, false]) {
      const ys = out.filter((n) => n.left === left).map((n) => n.y).sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(23.99);
      expect(ys[0]).toBeGreaterThanOrEqual(12);
      expect(ys.at(-1)).toBeLessThanOrEqual(588);
    }
    if (rim) for (const n of out) expect(Math.hypot(n.x - F.cx, n.y - F.cy)).toBeGreaterThanOrEqual(F.r);
  });
  it("go further out where a dot would lie under the letters", () => {
    const one = [{ id: "x", a: 0, w: 80 }];
    const [free] = around(one, [], F, room, 24, false);
    const [moved] = around(one, [{ x: free!.x + 30, y: free!.y }], F, room, 24, false);
    expect(moved!.x).toBeGreaterThan(free!.x + 30);
  });
});

describe("a design with something new on it", () => {
  it("holds each new place after the one it hangs on, the last of its like", () => {
    const got = withAdded(small, [place("n", "a"), place("n1", "n"), place("k", "a2"), place("c", "m")]);
    expect(got.places).toHaveLength(10);
    const seen = new Set<string>();
    for (const p of got.places) {
      if (p.up) expect(seen.has(p.up)).toBe(true);
      seen.add(p.id);
    }
    expect(ringOf(got).kids.get("a")).toEqual(["a1", "a2", "n"]);
    expect(ringOf(got).areas).toEqual(["a", "b", "c"]);
    expect(withAdded(small, [])).toBe(small);
  });
});
