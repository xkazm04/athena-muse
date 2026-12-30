import { describe, expect, it } from "vitest";
import { withAdded, type AboveDesign, type AbovePlace, type Impact } from "../../design";
import { outAt, ringOf } from "../../round";
import { ALL, frameOf, nearer, readAt, seenFrom, shorter, spotAt, stacked } from "./eye";
import { lightOf } from "./light";
import { firstOf, sourceOf, stopsOf } from "./stops";

const place = (id: string, up: string | null, state: AbovePlace["state"] = "kept"): AbovePlace => ({ id, up, name: id, text: "", state });
/** Three areas of three parts, each part with three ends. */
const design: AboveDesign = {
  id: "d",
  places: [place("m", null), ...["a", "b", "c"].flatMap((a) => [place(a, "m"), ...[1, 2, 3].flatMap((p) => [place(`${a}${p}`, a), ...[1, 2, 3].map((e) => place(`${a}${p}${e}`, `${a}${p}`))])])],
  ties: [],
  hues: { a: 10, b: 120, c: 240 },
};
const impact: Impact = {
  id: "i",
  said: "",
  says: "It fits. Two things clash.",
  hits: [
    { id: "b2", how: "clash", why: "" },
    { id: "c11", how: "clash", why: "" },
    ...["b11", "b12", "b21", "b31", "c2"].map((id) => ({ id, how: "changes" as const, why: "" })),
    { id: "gone", how: "clash", why: "" },
  ],
  added: [place("lone", "c3"), place("n", "a1"), place("n1", "n"), place("n2", "n")],
};
const ring = ringOf(withAdded(design, impact.added));

describe("light along the branches", () => {
  const light = lightOf(ring, "n", ["b2", "c11", "a12"], new Set(["b2"]));
  const beam = (id: string) => light.beams.find((b) => b.id === id);
  it("runs in to where the ways part and out again", () => {
    expect(beam("a")).toMatchObject({ inward: true, load: 2 });
    expect(beam("b")).toMatchObject({ inward: false, load: 1 });
    // a place beside it is reached without the middle
    expect(beam("a12")).toMatchObject({ inward: false, load: 1 });
    expect(beam("a1")!.at).toBeGreaterThan(beam("n")!.at);
    expect(light.reach.get("a12")).toBeLessThan(light.reach.get("b2")!);
    expect(light.end).toBe(Math.max(...light.reach.values()));
  });
  it("is hurt only on the way to what cannot stay", () => {
    expect(beam("b2")!.bad).toBe(true);
    expect(beam("c")!.bad).toBe(false);
  });
  it("is nothing where there is nothing", () => expect(lightOf(ring, "nobody", ["a"]).beams).toEqual([]));
});

describe("what one goes through", () => {
  const stops = stopsOf(impact, ring);
  it("begins where the most new grows, or at the first change", () => {
    expect(sourceOf(impact)).toBe("n");
    expect(sourceOf({ ...impact, added: [place("x", "a1")] })).toBe("b11");
  });
  it("shows each clash alone, then the rest by area, three at most", () => {
    expect(stops.filter((s) => s.kind === "clash").map((s) => s.ids)).toEqual([["b2"], ["c11"]]);
    expect(stops.filter((s) => s.kind === "changes").map((s) => s.ids)).toEqual([["b11", "b12"], ["b21", "b31"], ["c2"]]);
    expect(stops.find((s) => s.kind === "new" && s.ids.includes("n"))!.ids).toEqual(["n", "n1", "n2"]);
  });
  it("takes one sentence of hers", () => expect(firstOf(impact.says)).toBe("It fits."));
});

describe("the eye", () => {
  const frame = frameOf(ring, { left: 0, top: 0, w: 1000, h: 560 }, 160, 30);
  it("keeps the whole tree in its room", () => {
    for (const s of ring.seats.values()) {
      const p = spotAt(s, ring.deep, frame, ALL);
      expect(p.x).toBeGreaterThanOrEqual(159);
      expect(p.x).toBeLessThanOrEqual(841);
      expect(p.y).toBeGreaterThanOrEqual(29);
      expect(p.y).toBeLessThanOrEqual(531);
    }
  });
  it("turns a place level with the eye, the tree ending where the words begin", () => {
    for (const left of [false, true]) {
      for (const id of ["a", "b2", "c33", "n1"]) {
        const eye = readAt(ring, [id], frame, { x: 700, y: 200, h: 400, left }, ALL);
        const p = spotAt(ring.seats.get(id)!, ring.deep, frame, eye);
        expect(p.y).toBeCloseTo(200);
        expect(left ? p.x >= 699 : p.x <= 701).toBe(true);
        expect(Math.abs(eye.a)).toBeLessThanOrEqual(Math.PI + 1e-9);
      }
    }
  });
  it("turns the shorter way", () => expect(shorter(0, 6)).toBeCloseTo(Math.PI * 2));
  it("stays on what it saw when the window changes, and on the pointer when it goes nearer", () => {
    const eye = readAt(ring, ["b2"], frame, { x: 700, y: 200, h: 400, left: false }, ALL);
    const seat = ring.seats.get("c11")!;
    const was = spotAt(seat, ring.deep, frame, eye);
    const other = { cx: 300, cy: 250, r: 120 };
    const same = spotAt(seat, ring.deep, other, seenFrom(eye, frame, other));
    expect(same.x).toBeCloseTo(was.x);
    expect(same.y).toBeCloseTo(was.y);
    const at = spotAt(seat, ring.deep, frame, ALL);
    const near = spotAt(seat, ring.deep, frame, nearer(ALL, frame, at, 2));
    expect(near.x).toBeCloseTo(at.x);
    expect(near.y).toBeCloseTo(at.y);
  });
  it("leaves the tree itself alone", () => expect(spotAt(ring.seats.get("a11")!, ring.deep, { cx: 0, cy: 0, r: 1 }, ALL).x).toBeCloseTo(Math.cos(ring.seats.get("a11")!.a) * outAt(3, ring.deep)));
});

describe("words beside their places", () => {
  it("stay apart and in their room", () => expect(stacked([100, 105, 390], [60, 60, 60], 20, 400, 10)).toEqual([100, 170, 340]));
  it("begin at the top when there are too many", () => expect(stacked([0, 0], [300, 300], 20, 400, 10)[0]).toBe(20));
});
