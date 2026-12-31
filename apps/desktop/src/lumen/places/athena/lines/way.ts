// The way of the one line over the window (ADR 0228): pieces that follow each other without a break, as points a few px
// apart. Arithmetic only.

export type At = readonly [x: number, y: number];

export interface Piece {
  points: readonly At[];
  /** Which of the four it is, by its place in PLACES; none for the ground between them. */
  part?: number;
  /** 0 is hers, 1 the person's; two when it turns from one to the other. */
  tint?: number | readonly [from: number, to: number];
  /** Another strand of it begins here, beside the ones before. */
  begins?: true;
}

export interface Run {
  from: number;
  to: number;
  part: number;
}
export interface Way {
  x: Float32Array;
  y: Float32Array;
  /** The colour at each point, 0 to 1. */
  tint: Float32Array;
  n: number;
  /** Which points belong together. */
  runs: Run[];
  /** The strands of it, each written at the same time as the others: one, where it does not part. */
  strands: { from: number; to: number }[];
}

/** Px from one point to the next. */
export const STEP = 3;

/** A smooth way through a few points, as many to each as it needs; it leaves and arrives level when `level`. */
export function through(points: readonly At[], level = false): At[] {
  const out: At[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const p = points[i - 2] ?? (level ? [a[0] - (b[0] - a[0]), a[1]] : a);
    const n = points[i + 1] ?? (level ? [b[0] + (b[0] - a[0]), b[1]] : b);
    // the closer two points are, the less of the way of the others is in between (centripetal)
    const [ta, tb, tc] = [Math.hypot(a[0] - p[0], a[1] - p[1]) ** 0.5 || 1e-3, far ** 0.5 || 1e-3, Math.hypot(n[0] - b[0], n[1] - b[1]) ** 0.5 || 1e-3];
    const m = (k: 0 | 1, end: boolean) => (end ? (b[k] - a[k]) / tb - (n[k] - a[k]) / (tb + tc) + (n[k] - b[k]) / tc : (a[k] - p[k]) / ta - (b[k] - p[k]) / (ta + tb) + (b[k] - a[k]) / tb) * tb;
    const [ax, ay, bx, by] = [m(0, false), m(1, false), m(0, true), m(1, true)];
    const steps = Math.max(2, Math.ceil(far / 2));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const u = k / steps;
      const [h1, h2, h3, h4] = [2 * u ** 3 - 3 * u * u + 1, u ** 3 - 2 * u * u + u, -2 * u ** 3 + 3 * u * u, u ** 3 - u * u];
      out.push([h1 * a[0] + h2 * ax + h3 * b[0] + h4 * bx, h1 * a[1] + h2 * ay + h3 * b[1] + h4 * by]);
    }
  }
  return out;
}

/** The pieces as one line, its points evenly apart. */
export function wayOf(pieces: readonly Piece[]): Way {
  const [xs, ys, ts]: [number[], number[], number[]] = [[], [], []];
  const runs: Run[] = [];
  const strands: Way["strands"] = [];
  let [lx, ly, over] = [NaN, NaN, 0];
  for (const { points, part = -1, tint = 0, begins } of pieces) {
    if (begins) [lx, ly, over] = [NaN, NaN, 0];
    const from = Number.isNaN(lx) ? xs.length : xs.length - 1;
    if (Number.isNaN(lx)) strands.push({ from, to: from });
    const [t0, t1] = typeof tint === "number" ? [tint, tint] : tint;
    const [first, last] = [points[0]?.[0] ?? 0, points.at(-1)?.[0] ?? 1];
    const put = (x: number, y: number) => {
      xs.push(x);
      ys.push(y);
      ts.push(t0 + (t1 - t0) * Math.max(0, Math.min(1, (x - first) / (last - first || 1))));
    };
    for (const [x, y] of points) {
      if (Number.isNaN(lx)) put(x, y);
      else {
        const far = Math.hypot(x - lx, y - ly);
        let at = STEP - over;
        for (; at <= far; at += STEP) put(lx + ((x - lx) * at) / far, ly + ((y - ly) * at) / far);
        over = far - (at - STEP);
      }
      [lx, ly] = [x, y];
    }
    runs.push({ from, to: xs.length - 1, part });
    strands.at(-1)!.to = xs.length - 1;
  }
  return { x: Float32Array.from(xs), y: Float32Array.from(ys), tint: Float32Array.from(ts), n: xs.length, runs, strands };
}

/** The point of the way that is nearest, and how far it is. */
export function nearest(way: Way, x: number, y: number): { i: number; far: number } {
  let [i, best] = [0, Infinity];
  for (let k = 0; k < way.n; k += 2) {
    const far = (way.x[k]! - x) ** 2 + (way.y[k]! - y) ** 2;
    if (far < best) [i, best] = [k, far];
  }
  return { i, far: Math.sqrt(best) };
}
