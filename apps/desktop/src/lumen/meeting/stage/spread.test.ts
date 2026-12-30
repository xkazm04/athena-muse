// @vitest-environment node
import { describe, expect, it } from "vitest";
import { dotOf, spread, type Standing, wireOf } from "./spread";

const HIGH = 38;
const label = (id: Standing["id"], y: number, more: Partial<Standing> = {}): Standing => ({
  id,
  side: "left",
  x: 200,
  y,
  high: HIGH,
  end: [560, y],
  limit: 900,
  ...more,
});
const heights = (all: readonly Standing[]) => all.map((s) => s.y);

describe("the labels on one side", () => {
  it("stand where they want to when nobody is in the way", () => {
    expect(heights(spread([label("mind", 150), label("form", 260), label("hear", 400)], 52))).toEqual([150, 260, 400]);
  });

  it("make room for each other, from top to bottom", () => {
    const all = spread([label("hear", 210), label("mind", 200), label("form", 205)], 52);
    expect(all.map((s) => s.id)).toEqual(["mind", "form", "hear"]);
    for (let i = 1; i < all.length; i++) expect(all[i]!.y - HIGH).toBeGreaterThan(all[i - 1]!.y);
  });

  it("keep out of the strip at the top", () => {
    const [first] = spread([label("mind", 20)], 52);
    expect(first!.y - HIGH).toBeGreaterThanOrEqual(52);
  });

  it("never stand in her words, however little room there is", () => {
    const all = spread([label("mind", 300, { limit: 340 }), label("form", 330, { limit: 340 }), label("hear", 500, { limit: 340 })], 52);
    for (const s of all) expect(s.y).toBeLessThanOrEqual(340);
    for (let i = 1; i < all.length; i++) expect(all[i]!.y - HIGH).toBeGreaterThan(all[i - 1]!.y);
  });
});

describe("a wire", () => {
  it("runs straight when its place is at its own height", () => {
    const s = label("mind", 150);
    expect(wireOf(s)).toBe("M200 150L560 150");
    expect(dotOf(s)).toEqual([560, 150]);
  });

  it("bends towards her just before its place, from either side", () => {
    expect(wireOf(label("mind", 150, { end: [560, 190] }))).toBe("M200 150L528 150L560 190");
    expect(wireOf(label("voice", 150, { side: "right", x: 1000, end: [700, 130] }))).toBe("M1000 150L716 150L700 130");
  });
});
