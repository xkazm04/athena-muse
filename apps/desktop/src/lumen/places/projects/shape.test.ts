// A box against the outline of a thing: on its edge, in the middle of it, in a hole and beside it.
import { describe, expect, it } from "vitest";
import { FIGURE_NAMES, figureOf } from "./figures";
import { crosses, ringsOf, under } from "./shape";

const box = (x: number, y: number, w = 4, h = 4) => ({ x, y, w, h });

describe("a word and a figure", () => {
  it("meet where a line goes through it, or ends in it", () => {
    expect(crosses([[0, 0], [100, 100]], box(48, 48))).toBe(true);
    expect(crosses([[0, 0], [50, 50]], box(48, 48))).toBe(true);
    expect(crosses([[0, 0], [100, 100]], box(60, 20))).toBe(false);
    expect(crosses([[0, 50], [100, 50]], box(20, 48))).toBe(true);
    expect(crosses([[0, 50], [40, 50]], box(48, 48))).toBe(false);
  });

  it("meet on the edge of the thing and inside it, not beside it", () => {
    const square = ringsOf("M10 10H90V90H10Z");
    expect(under(square, box(8, 40))).toBe(true);
    expect(under(square, box(50, 50))).toBe(true);
    expect(under(square, box(2, 40))).toBe(false);
  });

  it("follow a curve as it is drawn", () => {
    const round = ringsOf("M0 50Q50 -50 100 50Z");
    expect(under(round, box(48, 10))).toBe(true);
    expect(under(round, box(2, 2))).toBe(false);
  });
});

it.each(FIGURE_NAMES)("has an outline of the %s, about as large as its field", (name) => {
  const all = figureOf(name).rings.flat();
  expect(all.length).toBeGreaterThan(5);
  for (const [x, y] of all) expect(Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5))).toBeLessThan(0.62);
});
