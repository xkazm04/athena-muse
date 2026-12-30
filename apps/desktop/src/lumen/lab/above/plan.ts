// The round tree laid out once, its middle at 0 and its rim at 1: numbers in rows instead of objects, the lines and dots of
// one look gathered into one stroke, and a grid that knows what lies where. Going nearer or aside changes none of it, only
// how it is held before the window, so a picture costs a few dozen strokes however many places there are.

import type { Colors } from "./colors";
import type { Mark } from "./light";
import { outAt, type Point, type Ring } from "./round";

export interface Plan {
  ring: Ring;
  ids: readonly string[];
  /** Where in the rows a place stands. */
  nth: ReadonlyMap<string, number>;
  up: Int32Array;
  a: Float64Array;
  d: Float64Array;
  /** How far out it is, of the radius, and where that is. */
  r: Float64Array;
  x: Float64Array;
  y: Float64Array;
  /** The branch it is drawn with: what is out of the window is left away by branches. */
  part: Int32Array;
  parts: number;
}

/** Places in one piece of the tree at most: small enough that little of it is drawn beside the window. */
const PIECE = 48;
export function planOf(ring: Ring): Plan {
  const ids = [...ring.seats.keys()];
  const nth = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const plan: Plan = { ring, ids, nth, up: new Int32Array(n), a: new Float64Array(n), d: new Float64Array(n), r: new Float64Array(n), x: new Float64Array(n), y: new Float64Array(n), part: new Int32Array(n), parts: 1 };
  // how many hang on each: the design's order has a place before all that hangs on it
  const size = new Int32Array(n).fill(1);
  const order = [...ring.places.keys()].flatMap((id) => nth.get(id) ?? []);
  for (const i of [...order].reverse()) {
    const up = nth.get(ring.places.get(ids[i]!)!.up ?? "");
    if (up !== undefined) size[up]! += size[i]!;
  }
  // the trunk is one piece; what hangs on it is cut into pieces of about this many, side by side
  const open = new Map<number, { part: number; n: number }>();
  for (const id of ring.places.keys()) {
    const i = nth.get(id);
    if (i === undefined) continue;
    const place = ring.places.get(id)!;
    const up = place.up === null ? -1 : nth.get(place.up)!;
    plan.up[i] = up;
    if (up < 0 || size[i]! > PIECE) continue;
    if (plan.part[up]) {
      plan.part[i] = plan.part[up]!;
      continue;
    }
    let piece = open.get(up);
    if (!piece || piece.n + size[i]! > PIECE) open.set(up, (piece = { part: plan.parts++, n: 0 }));
    piece.n += size[i]!;
    plan.part[i] = piece.part;
  }
  settle(plan);
  return plan;
}

function stand(plan: Plan, i: number, a: number, d: number): void {
  const r = outAt(d, plan.ring.deep);
  [plan.a[i], plan.d[i], plan.r[i]] = [a, d, r];
  [plan.x[i], plan.y[i]] = [Math.cos(a) * r, Math.sin(a) * r];
}
/** Every place where it belongs. */
export function settle(plan: Plan): void {
  for (let i = 0; i < plan.ids.length; i++) {
    const seat = plan.ring.seats.get(plan.ids[i]!)!;
    stand(plan, i, seat.a, seat.d);
  }
}
/** From the ring there was to this one: what is new grows out of what it hangs on, what stayed goes to its new place. */
export function growing(plan: Plan, was: Ring): (s: number) => void {
  const n = plan.ids.length;
  const [a, d, seats] = [new Float64Array(n), new Float64Array(n), plan.ids.map((id) => plan.ring.seats.get(id)!)];
  plan.ids.forEach((id, i) => {
    let up: string | null | undefined = id;
    while (up && !was.seats.has(up)) up = plan.ring.places.get(up)?.up;
    const from = (up && was.seats.get(up)) || seats[i]!;
    [a[i], d[i]] = [from.a, from.d];
  });
  return (s) => {
    if (s >= 1) return settle(plan);
    for (let i = 0; i < n; i++) stand(plan, i, a[i]! + (seats[i]!.a - a[i]!) * s, d[i]! + (seats[i]!.d - d[i]!) * s);
  };
}

// ---------- strokes ----------
/** One stroke: everything that looks alike. `wide` in px of the window at the first sight. */
export interface Stroke {
  color: string;
  alpha: number;
  wide: number;
  path: Path2D;
  /** Dots that stand side by side are no wider than this, in the tree's own measure: a row of beads, and no sausage. */
  most?: number;
  /** And no smaller than this, in px of the window. */
  least?: number;
  /** The ground inside of an empty one. */
  hole?: boolean;
}
export class Strokes {
  private readonly all = new Map<string, Stroke>();
  of(color: string, alpha: number, wide: number, more?: Pick<Stroke, "most" | "least" | "hole">): Path2D {
    const key = `${color}|${alpha}|${wide}|${more?.most ?? ""}|${more?.hole ?? ""}`;
    let stroke = this.all.get(key);
    if (!stroke) this.all.set(key, (stroke = { color, alpha, wide, path: new Path2D(), ...more }));
    return stroke.path;
  }
  list(): Stroke[] {
    return [...this.all.values()];
  }
}
/** A dot is a line of no length with round ends: thousands of them are one stroke, and where two overlap it is no brighter. */
export function dot(path: Path2D, x: number, y: number): void {
  path.moveTo(x, y);
  path.lineTo(x + 1e-5, y);
}
/** The tree's one curve, from what it hangs on to the place; its two points in between, `out` filled with them. */
function bend(plan: Plan, i: number, up: number, out: number[]): void {
  const m = (plan.r[up]! + plan.r[i]!) / 2;
  out[0] = Math.cos(plan.a[up]!) * m;
  out[1] = Math.sin(plan.a[up]!) * m;
  out[2] = Math.cos(plan.a[i]!) * m;
  out[3] = Math.sin(plan.a[i]!) * m;
}
const B = [0, 0, 0, 0];
export function curve(path: Path2D, plan: Plan, i: number): void {
  const up = plan.up[i]!;
  if (up < 0) return;
  bend(plan, i, up, B);
  path.moveTo(plan.x[up]!, plan.y[up]!);
  path.bezierCurveTo(B[0]!, B[1]!, B[2]!, B[3]!, plan.x[i]!, plan.y[i]!);
}
/** The same curve as far as `s`, begun at its outer end where `inward`; where it ends then. */
export function curveTo(path: Path2D, plan: Plan, i: number, s: number, inward: boolean): Point {
  const up = plan.up[i]!;
  bend(plan, i, up, B);
  const p = [plan.x[up]!, plan.y[up]!, B[0]!, B[1]!, B[2]!, B[3]!, plan.x[i]!, plan.y[i]!];
  const q = inward ? [p[6]!, p[7]!, p[4]!, p[5]!, p[2]!, p[3]!, p[0]!, p[1]!] : p;
  const mix = (a: number, b: number) => a + (b - a) * s;
  const [ax, ay, bx, by, cx, cy] = [mix(q[0]!, q[2]!), mix(q[1]!, q[3]!), mix(q[2]!, q[4]!), mix(q[3]!, q[5]!), mix(q[4]!, q[6]!), mix(q[5]!, q[7]!)];
  const [dx, dy, ex, ey] = [mix(ax, bx), mix(ay, by), mix(bx, cx), mix(by, cy)];
  const end = { x: mix(dx, ex), y: mix(dy, ey) };
  path.moveTo(q[0]!, q[1]!);
  path.bezierCurveTo(ax, ay, dx, dy, end.x, end.y);
  return end;
}

// ---------- the tree that stands ----------
/** A branch of it, and the box all of it lies in. */
export interface Branch {
  l: number;
  t: number;
  r: number;
  b: number;
  lines: readonly Stroke[];
  dots: readonly Stroke[];
}
export interface Looks {
  colors: Colors;
  hues: Readonly<Record<string, number>>;
  /** Lit, each in its own colour; the rest steps back while there is one. */
  lit: ReadonlyMap<string, string>;
  marks: ReadonlyMap<string, Mark> | null;
  small: boolean;
}
export function branchesOf(plan: Plan, o: Looks): Branch[] {
  const { ring } = plan;
  const { colors, lit, marks, small } = o;
  const quiet = lit.size > 0 || !!marks;
  const parts = Array.from({ length: plan.parts }, () => ({ l: Infinity, t: Infinity, r: -Infinity, b: -Infinity, lines: new Strokes(), dots: new Strokes(), open: new Strokes() }));
  const lines = new Map<string, string>();
  // an end has this much of the rim for itself
  const beads = (Math.PI * 2) / Math.max(1, plan.ids.length - ring.kids.size);
  for (let i = 0; i < plan.ids.length; i++) {
    const id = plan.ids[i]!;
    const [place, part, x, y, up] = [ring.places.get(id)!, parts[plan.part[i]!]!, plan.x[i]!, plan.y[i]!, plan.up[i]!];
    const hold = (px: number, py: number) => {
      if (px < part.l) part.l = px;
      if (px > part.r) part.r = px;
      if (py < part.t) part.t = py;
      if (py > part.b) part.b = py;
    };
    hold(x, y);
    const area = ring.areaOf.get(id) ?? "";
    let hue = lines.get(area);
    if (!hue) lines.set(area, (hue = colors.line(o.hues[area] ?? 200)));
    const [mark, light, d, open, empty] = [marks?.get(id), lit.get(id), ring.seats.get(id)!.d, place.state === "open", place.state === "empty"];
    if (up >= 0) {
      const fresh = mark === "new";
      const on = !quiet || light !== undefined || fresh;
      const alpha = fresh ? 0.95 : on ? (place.state === "kept" ? 0.85 : empty ? 0.35 : 0.5) : marks ? 0.27 : 0.18;
      curve(part.lines.of(fresh ? colors.hot : empty ? colors.dim : hue, alpha, fresh ? 1.6 : d < 2 ? 2.2 : 1), plan, i);
      hold(plan.x[up]!, plan.y[up]!);
      hold(B[0]!, B[1]!);
      hold(B[2]!, B[3]!);
    }
    // a touched one has a mark of its own
    if (mark || (small && empty && !light)) continue;
    const alpha = !quiet || light !== undefined ? 1 : marks ? 0.34 : 0.27;
    const r = light !== undefined ? (small ? 4 : 7) : open ? (small ? 2.2 : 4.6) : small ? 1 : Math.max(1.7, 3.6 - d * 0.45);
    if (empty && light === undefined) {
      dot(part.dots.of(colors.dim, alpha, r * 2 + 1, { most: beads * 0.8 }), x, y);
      dot(part.open.of(colors.bg, 1, r * 2 + 1, { most: beads * 0.8, hole: true }), x, y);
    } else if (light !== undefined || small || ring.kids.has(id)) dot((open || light !== undefined ? part.open : part.dots).of(light ?? (open ? colors.you : hue), alpha, r * 2), x, y);
    else dot((open ? part.open : part.dots).of(open ? colors.you : hue, alpha, r * 2, open ? { most: beads * 2, least: 5 } : { most: beads * 0.8 }), x, y);
  }
  return parts.filter((p) => p.l <= p.r).map((p) => ({ l: p.l, t: p.t, r: p.r, b: p.b, lines: p.lines.list(), dots: [...p.dots.list(), ...p.open.list()] }));
}

// ---------- what lies where ----------
const CELL = 0.05;
const KEY = (x: number, y: number) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(y / CELL) + 512;
export type Grid = ReadonlyMap<number, readonly number[]>;
export function gridOf(plan: Plan): Grid {
  const out = new Map<number, number[]>();
  for (let i = 0; i < plan.ids.length; i++) {
    const key = KEY(plan.x[i]!, plan.y[i]!);
    const cell = out.get(key);
    if (cell) cell.push(i);
    else out.set(key, [i]);
  }
  return out;
}
/** Every place in this box, in the tree's own measure. */
export function within(plan: Plan, grid: Grid, l: number, t: number, r: number, b: number, each: (i: number) => void): void {
  const [x0, x1, y0, y1] = [Math.max(-1.1, l), Math.min(1.1, r), Math.max(-1.1, t), Math.min(1.1, b)];
  for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
    for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++)
      for (const i of grid.get((cx + 512) * 1024 + cy + 512) ?? []) if (plan.x[i]! >= l && plan.x[i]! <= r && plan.y[i]! >= t && plan.y[i]! <= b) each(i);
}
/** The place nearest to a point, no further than `reach`; `first` counts as nearer by `by`. */
export function nearestTo(plan: Plan, grid: Grid, x: number, y: number, reach: number, first?: { has: (id: string) => boolean; by: number }): number {
  let [found, least] = [-1, reach];
  within(plan, grid, x - reach, y - reach, x + reach, y + reach, (i) => {
    const far = Math.hypot(plan.x[i]! - x, plan.y[i]! - y) - (first?.has(plan.ids[i]!) ? first.by : 0);
    if (far < least) [found, least] = [i, far];
  });
  return found;
}
