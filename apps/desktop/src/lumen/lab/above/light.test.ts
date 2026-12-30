import { describe, expect, it } from "vitest";
import { withAdded, type AboveDesign, type AbovePlace, type Impact } from "./design";
import { ringOf, spotAt } from "./round";
import { eyeAt, headOf, laneOf, lightOf, NOTE, noteAt, standFor, stepFrom, zoomAt, zoomFor } from "./light";

const place = (id: string, up: string | null): AbovePlace => ({ id, up, name: id, text: "", state: "kept" });
/** A small invented design: two areas, the first with two branches. */
const DESIGN: AboveDesign = {
  id: "d",
  places: [place("mid", null), place("a", "mid"), place("a1", "a"), place("a1x", "a1"), place("a1y", "a1"), place("a2", "a"), place("b", "mid"), place("b1", "b"), place("b2", "b")],
  ties: [],
  hues: { a: 10, b: 200 },
};
const IMPACT: Impact = {
  id: "i",
  said: "It gets a hook. And more.",
  says: "",
  hits: [
    { id: "a1y", how: "changes", why: "" },
    { id: "a2", how: "clash", why: "" },
    { id: "b2", how: "clash", why: "" },
    { id: "b1", how: "helps", why: "" },
    { id: "gone", how: "again", why: "" },
  ],
  added: [place("new", "a1x"), place("new2", "new")],
};
const ring = ringOf(withAdded(DESIGN, IMPACT.added));

describe("the light of something new", () => {
  it("begins at the first new place and counts the steps along the branches to each touched one", () => {
    const light = lightOf(ring, IMPACT);
    expect(light.origin).toBe("new");
    // new -> a1x -> a1 -> a1y
    expect(light.far.get("a1y")).toBe(3);
    // new -> a1x -> a1 -> a -> a2
    expect(light.far.get("a2")).toBe(4);
    // through the middle: new, a1x, a1, a, mid, b, b2
    expect(light.far.get("b2")).toBe(6);
    expect(light.reach).toBe(6);
    expect(light.hits.has("gone")).toBe(false);
  });

  it("makes a branch as wide as the places reached through it, and red where it leads to clashes only", () => {
    const { beams } = lightOf(ring, IMPACT);
    expect(beams.get("new")).toEqual({ n: 4, bad: 2, far: 1 });
    expect(beams.get("a1x")).toEqual({ n: 4, bad: 2, far: 2 });
    // out of a1: one goes to a1y, three go on inwards
    expect(beams.get("a1")).toEqual({ n: 3, bad: 2, far: 3 });
    expect(beams.get("a1y")).toEqual({ n: 1, bad: 0, far: 3 });
    expect(beams.get("a2")).toEqual({ n: 1, bad: 1, far: 4 });
    expect(beams.get("b")).toEqual({ n: 2, bad: 1, far: 5 });
    expect(beams.get("b2")).toEqual({ n: 1, bad: 1, far: 6 });
    expect(beams.has("new2")).toBe(false);
  });

  it("puts out the light to what is left out, and marks it", () => {
    const light = lightOf(ring, IMPACT, new Set(["b2", "new2"]));
    expect(light.beams.has("b2")).toBe(false);
    expect(light.beams.get("b")).toEqual({ n: 1, bad: 0, far: 5 });
    expect(light.marks.get("b2")).toBe("out");
    expect(light.marks.get("new2")).toBe("out");
    expect(light.marks.get("a2")).toBe("clash");
    expect(light.reach).toBe(6);
  });

  it("goes through a kind in the order of the circle and stops at its end", () => {
    const light = lightOf(ring, IMPACT);
    expect(light.lanes.clash).toEqual(["a2", "b2"]);
    expect(light.lanes.new).toEqual(["new", "new2"]);
    expect(stepFrom(light, null, 1)).toBe("a2");
    expect(stepFrom(light, "a2", 1)).toBe("b2");
    expect(stepFrom(light, "b2", 1)).toBeNull();
    expect(stepFrom(light, "b2", -1)).toBe("a2");
    expect(laneOf(light, "new2")).toBe("new");
    expect(laneOf(light, "a")).toBeNull();
  });

  it("begins at the first touched place where nothing is new", () => {
    const light = lightOf(ringOf(DESIGN), { ...IMPACT, added: [] });
    expect(light.origin).toBe("a1y");
    expect(light.far.get("a1y")).toBe(0);
    expect(light.far.get("a2")).toBe(3);
  });
});

describe("going to a place", () => {
  const frame = { cx: 500, cy: 300, r: 200 };
  it("puts it at the point asked for", () => {
    const eye = eyeAt(ring, "b2", frame, { x: 420, y: 310 }, 3)!;
    const at = spotAt(ring.seats.get("b2")!, ring.deep, frame, eye);
    expect(at.x).toBeCloseTo(420);
    expect(at.y).toBeCloseTo(310);
    expect(eyeAt(ring, "nowhere", frame, { x: 0, y: 0 }, 3)).toBeNull();
  });
  it("goes no nearer than one can keep one's bearings, and near enough to read", () => {
    expect(zoomFor(ring, frame)).toBe(2.1);
    const many: AbovePlace[] = [place("mid", null), place("a", "mid"), ...Array.from({ length: 3000 }, (_, i) => place(`e${i}`, "a"))];
    const wide = ringOf({ ...DESIGN, places: many });
    expect(zoomFor(wide, frame)).toBe(4.6);
    // an end at the rim is read from as near as the crowd asks, an area from where its places are still in sight
    expect(zoomAt(wide, "e7", frame)).toBeCloseTo(330 / 80);
    expect(zoomAt(wide, "a", frame)).toBeCloseTo(1.8);
    expect(zoomAt(ring, "b2", frame)).toBe(2.1);
  });
});

describe("what is said of a place", () => {
  const insets = { top: 6, bottom: 46, left: 0, right: 0 };
  it("stands beside it, in the window, and clear of the words at the corner", () => {
    for (const w of [1280, 1440, 1920])
      for (const side of ["left", "right"] as const)
        for (const words of [{ left: 354, right: 0 }, { left: 0, right: 354 }]) {
          const room = { size: { w, h: 604 }, insets };
          const p = standFor(side, room, words);
          const at = noteAt(p, side, NOTE, room);
          expect(at.x).toBeGreaterThanOrEqual(words.left);
          expect(at.x + NOTE.w).toBeLessThanOrEqual(w - words.right);
          expect(side === "left" ? at.x + NOTE.w : p.x).toBeLessThan(side === "left" ? p.x : at.x);
          expect(at.y).toBeGreaterThan(insets.top);
        }
  });
});

describe("the head", () => {
  it("is the person's first sentence while it is short", () => {
    expect(headOf(IMPACT)).toBe("It gets a hook.");
    expect(headOf({ said: "No full stop here", added: [] })).toBe("No full stop here");
    expect(headOf({ said: `${"A very long thought ".repeat(6)}. More.`, added: IMPACT.added })).toBe("new");
  });
});
