// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { ReliefPoint } from "../meeting/types";
import { type Emblem, EMBLEMS, emblemSheet, strokeOf } from "./emblems";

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
    expect([...EMBLEMS].sort()).toEqual(["ask", "behind", "blocked", "calm", "card", "day", "draft", "failing", "found", "overdue", "paper", "unknown"]);
    expect(new Set(EMBLEMS.map((e) => emblemSheet(e).key)).size).toBe(EMBLEMS.length);
  });

  it("measure a long stroke only where a point is near it, and there exactly", () => {
    const points = Array.from({ length: 60 }, (_, i) => [i / 30 - 1, Math.sin(i / 4) * 0.4] as const);
    const near = strokeOf(points, 0.05);
    let there = 0;
    for (let x = -1.2; x < 1.2; x += 0.013)
      for (let y = -0.6; y < 0.6; y += 0.017) {
        const pieces = points.slice(1).map(([x1, y1], i) => {
          const [x0, y0] = points[i]!;
          const k = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)));
          return Math.hypot(x - x0 - k * (x1 - x0), y - y0 - k * (y1 - y0));
        });
        const d = Math.min(...pieces);
        if (d < 0.05) there++;
        expect(near(x, y)).toBeCloseTo(d < 0.05 ? d : 9, 9);
      }
    expect(there).toBeGreaterThan(300);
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
