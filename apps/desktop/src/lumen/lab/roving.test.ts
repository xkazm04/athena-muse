// Where an arrow goes (roving.ts): to the nearest point as the points stand on screen, so a mirrored page
// needs no second rule.
import { describe, expect, it } from "vitest";
import { nearest, type Box } from "./roving";

const box = (left: number, top: number, width = 100, height = 18): Box => ({ left, top, right: left + width, bottom: top + height });
// two columns of three
const all = [box(0, 0), box(0, 20), box(0, 40), box(120, 0), box(120, 20), box(120, 40)];
const go = (from: number, way: "left" | "right" | "up" | "down") => nearest(all[from]!, all.map((b, i) => (i === from ? box(9999, 9999) : b)), way);

describe("an arrow", () => {
  it("keeps to its column up and down, and to its row aside", () => {
    expect(go(0, "down")).toBe(1);
    expect(go(2, "up")).toBe(1);
    expect(go(1, "right")).toBe(4);
    expect(go(4, "left")).toBe(1);
  });
  it("finds nothing where nothing stands", () => {
    const own = all[0]!;
    expect(nearest(own, all.slice(1), "up")).toBe(-1);
    expect(nearest(own, all.slice(1), "left")).toBe(-1);
    expect(nearest(own, [], "down")).toBe(-1);
  });
  it("prefers what stands straight below over what stands nearer but aside", () => {
    expect(nearest(box(0, 0), [box(130, 20), box(0, 60)], "down")).toBe(1);
  });
  it("takes a short name under a long one, not its neighbour", () => {
    expect(nearest(box(0, 0, 200), [box(0, 20, 40), box(60, 20, 140)], "down")).toBe(0);
  });
});
