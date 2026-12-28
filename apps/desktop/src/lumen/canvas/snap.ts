// What one drags stands still where an edge or its middle is in line with a neighbour's: tidy without measuring. Pure.

import type { Box, Spot } from "./types";

/** A line through the edges or middles that stand in line: at `at` on its axis, from `from` to `to` along the other. */
export interface Guide {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}
export interface Snap {
  by: Spot;
  guides: readonly Guide[];
}

const lines = (from: number, size: number) => [from, from + size / 2, from + size] as const;

/** How far `b` has to go to stand in line with one of `others`, at most `reach` (in px of the world) on each axis, and
 *  the lines that show it. The nearest line wins, among equals the nearest neighbour. */
export function snapTo(b: Box, others: readonly Box[], reach: number): Snap {
  const names = (axis: "x" | "y") => (axis === "x" ? (["w", "y", "h"] as const) : (["h", "x", "w"] as const));
  const find = (axis: "x" | "y"): { by: number; far: number; at: number; of: Box } | null => {
    const [size, across, long] = names(axis);
    let best: { by: number; far: number; at: number; of: Box } | null = null;
    for (const o of others) {
      const far = Math.max(0, o[across] - b[across] - b[long], b[across] - o[across] - o[long]);
      for (const line of lines(o[axis], o[size]))
        for (const own of lines(b[axis], b[size])) {
          const by = line - own;
          if (Math.abs(by) > reach) continue;
          if (!best || Math.abs(by) < Math.abs(best.by) - 0.01 || (Math.abs(by) < Math.abs(best.by) + 0.01 && far < best.far)) best = { by, far, at: line, of: o };
        }
    }
    return best;
  };
  const [x, y] = [find("x"), find("y")];
  const by = { x: x?.by ?? 0, y: y?.by ?? 0 };
  const there = { ...b, x: b.x + by.x, y: b.y + by.y };
  const guide = (axis: "x" | "y", { at, of }: { at: number; of: Box }): Guide => {
    const [, across, long] = names(axis);
    return { axis, at, from: Math.min(there[across], of[across]), to: Math.max(there[across] + there[long], of[across] + of[long]) };
  };
  return { by, guides: [...(x ? [guide("x", x)] : []), ...(y ? [guide("y", y)] : [])] };
}
