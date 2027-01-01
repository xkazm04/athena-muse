// Two threads that are one (ADR 0228), and a line as a hand draws it. Arithmetic only.

type At = readonly [x: number, y: number];

const f = (v: number) => v.toFixed(1);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A line that goes through these points as a hand would draw it. */
function curve(points: readonly At[]): string {
  const [first] = points;
  if (!first) return "";
  let d = `M${f(first[0])} ${f(first[1])}`;
  for (let i = 1; i < points.length; i++) {
    const [p, a, b, n] = [points[Math.max(0, i - 2)]!, points[i - 1]!, points[i]!, points[Math.min(points.length - 1, i + 1)]!];
    d += `C${f(a[0] + (b[0] - p[0]) / 6)} ${f(a[1] + (b[1] - p[1]) / 6)} ${f(b[0] - (n[0] - a[0]) / 6)} ${f(b[1] - (n[1] - a[1]) / 6)} ${f(b[0])} ${f(b[1])}`;
  }
  return d;
}

export interface Braid {
  /** In the order they are laid down: what comes later lies over what came before. */
  lays: { whose: "hers" | "yours"; hairs: string[]; over: string }[];
}
/** Two bands of hairs that come from apart and cross as often as `turns`; they lie over each other in turn. `begins`: where
 *  they have met, as a share of the way. */
export function braidOf(w: number, h: number, turns: number, begins = 0.2, hairs = 9): Braid {
  const mid = h * 0.5;
  // from here on they are one: before it they come from two sides
  const swing = (u: number) => {
    const open = clamp(1 - u / begins, 0, 1);
    return h * (0.15 + 0.3 * open * open);
  };
  const turnAt = (u: number) => Math.PI * (0.5 + Math.max(0, u - begins * 0.5) * (turns / (1 - begins * 0.5)));
  const y = (whose: 1 | -1, u: number, k: number) => {
    const spread = ((k - (hairs - 1) / 2) / hairs) * h * (0.13 + 0.22 * clamp(1 - u / begins, 0, 1) ** 2);
    const a = turnAt(u);
    // turned to the side a band is narrow
    return mid + whose * (swing(u) * Math.sin(a)) + spread * (0.3 + 0.7 * Math.abs(Math.sin(a)));
  };
  const x = (u: number) => w * (-0.03 + 1.06 * u);
  const crossing = (n: number) => begins * 0.5 + ((n + 0.5) * (1 - begins * 0.5)) / turns;
  const line = (whose: 1 | -1, from: number, to: number, k: number) => {
    const steps = Math.max(6, Math.round((to - from) * 60));
    return curve(Array.from({ length: steps + 1 }, (_, i): At => [x(from + ((to - from) * i) / steps), y(whose, from + ((to - from) * i) / steps, k)]));
  };
  const lays: Braid["lays"] = [];
  const cuts = [0, ...Array.from({ length: turns - 1 }, (_, n) => (crossing(n) + crossing(n + 1)) / 2), 1];
  for (let n = 0; n < cuts.length - 1; n++) {
    const [from, to] = [cuts[n]!, cuts[n + 1]!];
    for (const over of [false, true]) {
      const hers = (n % 2 === 0) === over;
      const way = hers ? -1 : 1;
      lays.push({
        whose: hers ? "hers" : "yours",
        hairs: Array.from({ length: hairs }, (_, k) => line(way, from, to, k)),
        over: over ? line(way, Math.max(from, crossing(n) - 0.03), Math.min(to, crossing(n) + 0.03), (hairs - 1) / 2) : "",
      });
    }
  }
  return { lays };
}
