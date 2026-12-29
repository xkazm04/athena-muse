// Which project the hand or a key means, where projects stand as small marks (ADR NEXT-sp). A mark need not be met: the
// one nearest to the hand is the one that speaks, and an arrow goes to the nearest one in its direction. Pure.

export interface Mark {
  id: string;
  x: number;
  y: number;
}

/** The one nearest to a point, no further from it than `reach`. */
export function nearestTo(marks: readonly Mark[], x: number, y: number, reach: number): Mark | undefined {
  let best: Mark | undefined;
  let far = reach;
  for (const m of marks) {
    const d = Math.hypot(m.x - x, m.y - y);
    if (d <= far) [best, far] = [m, d];
  }
  return best;
}

export type Way = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
const WAYS: Record<Way, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
export const isWay = (key: string): key is Way => key in WAYS;

/** Beside the way counts more than along it: the next one is the one that lies ahead. */
const BESIDE = 2.2;

/** The nearest one in a direction. What lies more beside the way than along it is taken only where nothing lies ahead. */
export function towards(marks: readonly Mark[], from: Mark, way: Way): Mark | undefined {
  const [dx, dy] = WAYS[way];
  let best: Mark | undefined;
  let least = Infinity;
  for (const m of marks) {
    if (m.id === from.id) continue;
    const [x, y] = [m.x - from.x, m.y - from.y];
    const along = x * dx + y * dy;
    if (along <= 0.5) continue;
    const beside = Math.abs(x * dy) + Math.abs(y * dx);
    const cost = along + beside * BESIDE + (beside > along * 1.6 ? 1e4 : 0);
    if (cost < least) [best, least] = [m, cost];
  }
  return best;
}
