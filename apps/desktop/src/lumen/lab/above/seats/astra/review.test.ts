import { describe, expect, it } from "vitest";
import { withAdded, type AboveDesign, type AbovePlace, type Impact } from "../../design";
import { ringOf } from "../../round";
import { lightOf, reviewOf, sample, spread, toggle } from "./review";

const place = (id: string, up: string | null): AbovePlace => ({ id, up, name: id, text: "", state: "draft" });
const design: AboveDesign = {
  id: "simulated",
  places: [place("root", null), place("a", "root"), place("b", "a"), place("c", "root"), place("d", "c"), place("e", "c")],
  hues: {}, ties: [],
};
const impact: Impact = {
  id: "trial", said: "", says: "",
  added: [place("f", "b"), place("g", "f"), place("h", "f"), place("i", "g")],
  hits: [
    { id: "b", how: "changes", why: "" },
    { id: "e", how: "clash", why: "" },
    { id: "a", how: "helps", why: "" },
    { id: "d", how: "clash", why: "" },
  ],
};
const ring = ringOf(withAdded(design, impact.added));

describe("one change", () => {
  it("starts at its first new place and reviews clashes in Athena's order", () => {
    const review = reviewOf(impact, ring);
    expect(review.source?.id).toBe("f");
    expect(review.items.map(i => i.id)).toEqual(["e", "d", "b", "a", "f", "g", "h", "i"]);
    expect(reviewOf({ ...impact, added: [] }, ring).source?.id).toBe("b");
  });
  it("crosses shared branches once and stops at the last hit", () => {
    const light = lightOf(ring, "f", ["f", "d", "e", "a", "g"]);
    expect(light.paths.filter(x => x.inward).map(x => x.id)).toEqual(["f", "b", "a"]);
    expect(light.paths.filter(x => !x.inward).map(x => x.id)).toEqual(["g", "c", "d", "e"]);
    expect(light.distance.get("g")).toBe(1);
    expect(light.distance.get("d")).toBe(5);
    expect(light.depth).toBe(5);
  });
  it("restores only the necessary new ancestors, leaving siblings out", () => {
    const before = toggle(impact, new Set(), "f");
    expect(toggle(impact, before, "i")).toEqual(new Set(["h"]));
    expect(before).toEqual(new Set(["f", "g", "h", "i"]));
  });
  it("declining a change does not remove its existing place", () => {
    expect(toggle(impact, new Set(), "b")).toEqual(new Set(["b"]));
  });
});

it("keeps the order and the full height of captions inside the available space", () => {
  const ys = [96, 52, 54, 104].map(y => ({ y }));
  expect(spread(ys, 16, 85, 22).map(s => s.y)).toEqual([19, 41, 63, 85]);
  expect(spread(ys, 16, 55, 22)).toHaveLength(2);
  expect(spread(ys, 100, 80, 22)).toEqual([]);
});

it("spreads names along a crowded branch instead of cutting off the far end", () => {
  expect(sample([0, 1, 2, 3, 4, 5, 6], 3)).toEqual([0, 3, 6]);
  expect(sample([0, 1], 4)).toEqual([0, 1]);
});
