// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { ReliefPoint } from "../meeting/types";
import { type Emblem, EMBLEMS, emblemSheet } from "./emblems";

const [COLUMNS, ROWS] = [190, 115];
const ASPECT = COLUMNS / ROWS;

/** Every point of the picture, coarser than the ground draws it. */
function pointsOf(of: Emblem): { x: number; y: number; at: ReliefPoint }[] {
  const draw = emblemSheet(of).draw();
  const all: { x: number; y: number; at: ReliefPoint }[] = [];
  for (let row = 0; row < ROWS; row++)
    for (let column = 0; column < COLUMNS; column++) {
      const [x, y] = [(((column + 0.5) / COLUMNS) * 2 - 1) * ASPECT, ((row + 0.5) / ROWS) * 2 - 1];
      const at: ReliefPoint = [0, 0, 0, 0];
      draw(x, y, at, column, row);
      if (at[1] > 0.05) all.push({ x, y, at });
    }
  return all;
}

describe("the pictures of what waits", () => {
  it("has one for every kind and one for nothing", () => {
    expect([...EMBLEMS].sort()).toEqual(["ask", "blocked", "calm", "card", "draft", "failing", "found", "overdue", "unknown"]);
    expect(new Set(EMBLEMS.map((e) => emblemSheet(e).key)).size).toBe(EMBLEMS.length);
  });

  // her question mark is written with a font, which only a window has
  it.each(["blocked", "calm", "card", "draft", "failing", "found", "overdue", "unknown"] as const)("%s: something stands there, and a part of it is the person's", (of) => {
    const all = pointsOf(of);
    expect(all.length).toBeGreaterThan(400);
    const yours = all.filter((p) => p.at[3] > 0.5);
    expect(yours.length).toBeGreaterThan(10);
    expect(yours.length).toBeLessThan(all.length * 0.75);
    for (const { x, y, at } of all) {
      expect(at.every(Number.isFinite)).toBe(true);
      expect(at[0]).toBeLessThan(1);
      // the picture fades towards its edges: nothing of theirs stands out there
      if (at[1] > 0.6 && at[3] > 0.5) expect(Math.max(Math.abs(x) / ASPECT, Math.abs(y))).toBeLessThan(0.9);
    }
  });
});
