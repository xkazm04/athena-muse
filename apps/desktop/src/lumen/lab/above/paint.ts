// The round tree on two canvases. The one below holds the tree as it stands; the one above what changes on it: the light of
// something new from where it grows to all it touches, a mark of its kind on each touched place, what a pointed place rests
// on, and names. Both are drawn in the tree's own measure and held before the window, so nothing is laid out for a picture.

import type { Colors } from "./colors";
import { curve, curveTo, dot, Strokes, type Branch, type Plan, type Stroke } from "./plan";
import type { Light, Mark } from "./light";
import { wayOf, type Eye, type Frame, type Point } from "./round";
import type { Label } from "./labels";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Tied {
  id: string;
  /** The pointed place rests on it; otherwise it rests on the pointed one. */
  on: boolean;
}
/** How the tree is held before the window: `k` px to its radius, its middle at `x` and `y`, lines `near` times as wide. */
export interface Held {
  k: number;
  x: number;
  y: number;
  near: number;
  w: number;
  h: number;
  /** Dots of the screen to a px. */
  ratio: number;
  small: boolean;
}
export const heldBy = (frame: Frame, eye: Eye, size: { w: number; h: number }, ratio: number, small = false): Held => ({ k: frame.r * eye.z, x: frame.cx + eye.x, y: frame.cy + eye.y, near: Math.pow(eye.z, 0.3), ...size, ratio, small });

const FULL = Math.PI * 2;
const unit = (n: number) => Math.min(1, Math.max(0, n));
/** In the tree's own measure from here, and in px of the window again. */
const inTree = (pen: CanvasRenderingContext2D, v: Held) => pen.setTransform(v.ratio * v.k, 0, 0, v.ratio * v.k, v.ratio * v.x, v.ratio * v.y);
const inWindow = (pen: CanvasRenderingContext2D, v: Held) => pen.setTransform(v.ratio, 0, 0, v.ratio, 0, 0);
export function wipe(pen: CanvasRenderingContext2D, v: Held): void {
  inWindow(pen, v);
  pen.globalAlpha = 1;
  pen.clearRect(0, 0, v.w, v.h);
}
/** `px` is one px of the window in the measure it is drawn in. */
function draw(pen: CanvasRenderingContext2D, all: readonly Stroke[], k: number, alpha = 1, px = 1): void {
  for (const s of all) {
    pen.strokeStyle = s.color;
    pen.globalAlpha = s.alpha * alpha;
    let wide = s.wide * k;
    if (s.most !== undefined) wide = Math.min(wide, Math.max(s.most, (s.least ?? 2.4) * px));
    if (s.hole) wide -= 2 * px;
    if (wide <= 0) continue;
    pen.lineWidth = wide;
    pen.stroke(s.path);
  }
}

export function paintTree(pen: CanvasRenderingContext2D, v: Held, branches: readonly Branch[]): void {
  wipe(pen, v);
  inTree(pen, v);
  pen.lineCap = "round";
  const by = 24 / v.k;
  const [l, t, r, b] = [-v.x / v.k - by, -v.y / v.k - by, (v.w - v.x) / v.k + by, (v.h - v.y) / v.k + by];
  const seen = branches.filter((x) => x.r > l && x.l < r && x.b > t && x.t < b);
  for (const x of seen) draw(pen, x.lines, (v.small ? 0.6 : v.near) / v.k);
  for (const x of seen) draw(pen, x.dots, v.near / v.k, 1, 1 / v.k);
}

// ---------- the light ----------
export interface Beams {
  light: Light;
  /** All of it, once it stands; and while one place is read the way to it, bright, before the rest. */
  all: readonly Stroke[];
  way: readonly Stroke[];
  glow: { trunk: Path2D; twigs: Path2D; way: Path2D };
  /** The touched places, the weighty ones last, each with what lies nearest to it. */
  marks: readonly { i: number; id: string; mark: Mark; far: number; room: number; off: { x: number; y: number; far: number; size: number } | null }[];
  each: readonly { i: number; far: number; wide: number; color: string; inward: boolean }[];
}
/** Px of a mark, from its middle. */
const SIZE: Record<Mark, number> = { clash: 7.6, again: 6.4, changes: 5.2, out: 5.4, new: 4.2, helps: 3.4 };
const WEIGHT: Record<Mark, number> = { out: 0, helps: 1, changes: 2, new: 3, again: 4, clash: 5 };
/** Between the middle of a tree read and the touched one: the branches the light took to it. */
export function wayTo(light: Light, plan: Plan, id: string | null): ReadonlySet<string> {
  if (!id || !light.origin) return new Set();
  const [from, to] = [wayOf(plan.ring, light.origin), wayOf(plan.ring, id)];
  const both = new Set(from.filter((x) => to.includes(x)));
  return new Set([...from, ...to].filter((x) => !both.has(x)));
}
export function beamsOf(plan: Plan, light: Light, colors: Colors, focus: string | null): Beams {
  const inwards = new Set(light.origin ? wayOf(plan.ring, light.origin) : []);
  const to = wayTo(light, plan, focus);
  const [all, way, glow] = [new Strokes(), new Strokes(), { trunk: new Path2D(), twigs: new Path2D(), way: new Path2D() }];
  const each = [...light.beams].flatMap(([id, beam]) => {
    const i = plan.nth.get(id);
    if (i === undefined) return [];
    const wide = Math.round((0.8 + 0.72 * Math.sqrt(beam.n)) * 4) / 4;
    const color = beam.bad === beam.n ? colors.bad : colors.hot;
    if (to.has(id)) {
      curve(way.of(color, 0.96, Math.max(wide, 2.4)), plan, i);
      curve(glow.way, plan, i);
    } else {
      curve(all.of(color, 0.94, wide), plan, i);
      curve(beam.n > 5 ? glow.trunk : glow.twigs, plan, i);
    }
    return [{ i, far: beam.far, wide, color, inward: inwards.has(id) }];
  });
  const touched = [...light.marks].flatMap(([id, mark]) => (plan.nth.has(id) ? [{ i: plan.nth.get(id)!, id, mark, far: light.far.get(id) ?? 0 }] : [])).sort((a, b) => WEIGHT[a.mark] - WEIGHT[b.mark]);
  const marks = touched.map((m, nth) => {
    let [room, off] = [9, null as Beams["marks"][number]["off"]];
    touched.forEach((o, other) => {
      if (o.i === m.i) return;
      const [x, y] = [plan.x[m.i]! - plan.x[o.i]!, plan.y[m.i]! - plan.y[o.i]!];
      const far = Math.hypot(x, y);
      room = Math.min(room, far);
      // it gives way to the weightier one beside it
      if (other > nth && far > 0 && (!off || far < off.far)) off = { x: x / far, y: y / far, far, size: SIZE[o.mark] };
    });
    return { ...m, room, off };
  });
  return { light, all: all.list(), way: way.list(), glow, marks, each };
}

/** The light: wide where many are reached through a branch, and red where it leads to nothing but clashes. While it runs, each
 *  branch is drawn as far as it has come, with a spark at its head; while one place is read, only the way to it is bright. */
export function paintLight(pen: CanvasRenderingContext2D, v: Held, plan: Plan, beams: Beams, colors: Colors, came: number, reading: boolean): void {
  inTree(pen, v);
  pen.lineCap = "round";
  const k = (v.small ? 0.5 : v.near) / v.k;
  const rest = reading ? 0.34 : 1;
  if (came === Infinity) {
    if (!v.small) {
      pen.strokeStyle = colors.cool;
      pen.globalAlpha = 0.11 * rest;
      pen.lineWidth = 15 * k;
      pen.stroke(beams.glow.trunk);
      pen.lineWidth = 7 * k;
      pen.stroke(beams.glow.twigs);
      pen.globalAlpha = 0.16;
      pen.lineWidth = 13 * k;
      pen.stroke(beams.glow.way);
    }
    draw(pen, beams.all, k, rest);
    draw(pen, beams.way, k);
    return;
  }
  const [strokes, glow, heads] = [new Strokes(), new Path2D(), new Path2D()];
  for (const b of beams.each) {
    const s = unit(came - (b.far - 1));
    if (!s) continue;
    if (s === 1) {
      curve(strokes.of(b.color, 0.94, b.wide), plan, b.i);
      curve(glow, plan, b.i);
    } else {
      const end = curveTo(strokes.of(b.color, 0.94, b.wide), plan, b.i, s, b.inward);
      curveTo(glow, plan, b.i, s, b.inward);
      dot(heads, end.x, end.y);
    }
  }
  draw(pen, [{ color: colors.cool, alpha: 0.12, wide: 9, path: glow }, ...strokes.list(), { color: colors.cool, alpha: 0.2, wide: 17, path: heads }, { color: colors.hot, alpha: 1, wide: 5, path: heads }], k);
}

/** The colour a kind is said in: red-pink what cannot stand, amber what waits for the person's eye, the rest in the light's own. */
export const toneOf = (mark: Mark, colors: Colors): string => (mark === "clash" ? colors.bad : mark === "again" ? colors.you : mark === "new" ? colors.hot : mark === "out" ? colors.dim : colors.cool);

export interface Read {
  /** The one that is read, the one that comes after it, and those that were read already. */
  focus: string | null;
  next: string | null;
  seen: ReadonlySet<string>;
}
/** A mark on each touched place, as large as it weighs: a clash the largest and haloed, to look again a ring, a change a dot,
 *  a help a small one. Each has a rim of the ground round it, so two side by side stay two. One that was read has lost its
 *  halo and has a hole; one left out is a struck ring. They come up as the light reaches them. */
export function paintMarks(pen: CanvasRenderingContext2D, v: Held, plan: Plan, beams: Beams, colors: Colors, came: number, read: Read): void {
  inWindow(pen, v);
  const { small } = v;
  const k = small ? 0.42 : Math.min(v.near, 1.35);
  const ring = (x: number, y: number, r: number, color: string, alpha: number, wide: number) => {
    pen.beginPath();
    pen.arc(x, y, r, 0, FULL);
    pen.globalAlpha = alpha;
    pen.strokeStyle = color;
    pen.lineWidth = wide;
    pen.stroke();
  };
  const disc = (x: number, y: number, r: number, color: string, alpha = 1) => {
    pen.beginPath();
    pen.arc(x, y, r, 0, FULL);
    pen.globalAlpha = alpha;
    pen.fillStyle = color;
    pen.fill();
  };
  for (const { i, id, mark, far, room, off } of beams.marks) {
    let [x, y] = [v.x + plan.x[i]! * v.k, v.y + plan.y[i]! * v.k];
    if (x < -30 || y < -30 || x > v.w + 30 || y > v.h + 30) continue;
    const up = unit(came - far);
    if (!up) {
      disc(x, y, 2 * k, colors.dim, 0.5);
      continue;
    }
    // a little past its size, then back to it; where two are close, both are smaller
    const [focus, seen, color] = [id === read.focus, read.seen.has(id), toneOf(mark, colors)];
    const tight = small || focus ? 1 : Math.min(1, Math.max(mark === "clash" ? 0.8 : 0.62, (room * v.k) / (13 * k)));
    const g = k * tight * (up < 1 ? 0.3 + up * 0.95 : 1);
    const size = SIZE[mark];
    // one that would lie under a weightier one goes aside for it, no further than its own size
    if (off && !small) {
      const by = Math.min(size * 1.8, Math.max(0, (size * tight + off.size) * k + 3 - off.far * v.k));
      [x, y] = [x + off.x * by, y + off.y * by];
    }
    if (!small) disc(x, y, size * g + 2, colors.bg);
    if (mark === "out") {
      ring(x, y, 4.8 * g, colors.dim, 1, small ? 1 : 1.3);
      if (!small) {
        pen.beginPath();
        pen.moveTo(x - 7 * g, y + 7 * g);
        pen.lineTo(x + 7 * g, y - 7 * g);
        pen.stroke();
      }
    } else if (mark === "again") {
      ring(x, y, 5.2 * g, color, seen && !focus ? 0.62 : 1, small ? 1.2 : seen && !focus ? 1.3 : 2.4);
    } else {
      const open = mark === "new" && plan.ring.places.get(id)!.state === "open";
      if (mark === "clash" && !small && !seen) ring(x, y, 12.5 * g, color, 0.36, 1.3);
      disc(x, y, size * g, open ? colors.you : color, seen && !focus && !small ? 0.72 : 1);
      if (seen && !focus && !small) disc(x, y, size * g * 0.46, colors.bg);
    }
    if (id === read.next && !small) ring(x, y, (size + 6) * k, colors.hot, 0.85, 1.3);
    if (focus) {
      ring(x, y, small ? 6 : 14 * k, small ? colors.hot : color, 0.9, small ? 1.4 : 1.4);
      if (!small) ring(x, y, 21 * k, color, 0.3, 1);
    }
  }
  // where the light begins it stands in rings of its own
  const from = beams.light.origin === null ? undefined : plan.nth.get(beams.light.origin);
  if (from !== undefined && !small && beams.light.marks.get(beams.light.origin!) !== "out") {
    const [x, y] = [v.x + plan.x[from]! * v.k, v.y + plan.y[from]! * v.k];
    ring(x, y, 9.5 * k, colors.hot, 0.8, 1.3);
    ring(x, y, 16 * k, colors.hot, 0.34, 1);
    ring(x, y, 24 * k, colors.hot, 0.14, 1);
  }
  pen.globalAlpha = 1;
}

/** The way to the middle from a pointed place, and from where the person stands. */
export function paintWay(pen: CanvasRenderingContext2D, v: Held, plan: Plan, ids: readonly (string | null)[], hue: (id: string) => string): void {
  inTree(pen, v);
  pen.lineCap = "round";
  for (const id of ids) {
    if (!id) continue;
    const path = new Path2D();
    for (const on of wayOf(plan.ring, id)) {
      const i = plan.nth.get(on);
      if (i !== undefined) curve(path, plan, i);
    }
    draw(pen, [{ color: hue(id), alpha: 0.95, wide: v.small ? 1.6 : 2.4, path }], (v.small ? 1 : v.near) / v.k);
  }
}

/** Where the person stands; and, for whoever goes by keys, where the arrows go on from. */
export function paintHere(pen: CanvasRenderingContext2D, v: Held, plan: Plan, at: string | null, keys: string | null, colors: Colors): void {
  inWindow(pen, v);
  for (const [id, r, color] of [[at, v.small ? 5 : 10, colors.ink], [keys, 15, colors.cool]] as const) {
    const i = id === null ? undefined : plan.nth.get(id);
    if (i === undefined) continue;
    pen.beginPath();
    pen.arc(v.x + plan.x[i]! * v.k, v.y + plan.y[i]! * v.k, r, 0, FULL);
    pen.globalAlpha = 1;
    pen.strokeStyle = color;
    pen.lineWidth = v.small ? 1.5 : 2;
    pen.stroke();
  }
}

/** From the pointed place to all it rests on, and from all that rests on it: through the inside of the ring, where no branch runs along. */
export function paintTies(pen: CanvasRenderingContext2D, v: Held, plan: Plan, over: string, ties: readonly Tied[], colors: Colors): void {
  const at = (id: string): Point | null => {
    const i = plan.nth.get(id);
    return i === undefined ? null : { x: v.x + plan.x[i]! * v.k, y: v.y + plan.y[i]! * v.k };
  };
  const from = at(over);
  if (!from) return;
  inWindow(pen, v);
  pen.strokeStyle = colors.cool;
  pen.lineWidth = 1.4;
  pen.globalAlpha = 0.8;
  for (const tie of ties) {
    const to = at(tie.id);
    if (!to) continue;
    const [hx, hy] = [(from.x + to.x) / 2, (from.y + to.y) / 2];
    pen.setLineDash(tie.on ? [] : [5, 4]);
    pen.beginPath();
    pen.moveTo(from.x, from.y);
    pen.quadraticCurveTo(hx + (v.x - hx) * 0.45, hy + (v.y - hy) * 0.45, to.x, to.y);
    pen.stroke();
    pen.setLineDash([]);
    pen.beginPath();
    pen.arc(to.x, to.y, 6.5, 0, FULL);
    pen.stroke();
  }
  pen.globalAlpha = 1;
}

/** From the place that is read to what is said of it. */
export function paintStem(pen: CanvasRenderingContext2D, v: Held, plan: Plan, id: string, box: Box, color: string): void {
  const i = plan.nth.get(id);
  if (i === undefined) return;
  const [x, y] = [v.x + plan.x[i]! * v.k, v.y + plan.y[i]! * v.k];
  const [tx, ty] = [x < box.x ? box.x : box.x + box.w, Math.min(box.y + box.h - 22, Math.max(box.y + 22, y))];
  const far = Math.hypot(tx - x, ty - y);
  const from = 14 * Math.min(v.near, 1.35) + 2;
  if (far <= from) return;
  inWindow(pen, v);
  pen.strokeStyle = color;
  pen.globalAlpha = 0.7;
  pen.lineWidth = 1.4;
  pen.beginPath();
  pen.moveTo(x + ((tx - x) / far) * from, y + ((ty - y) / far) * from);
  pen.lineTo(tx, ty);
  pen.stroke();
  pen.globalAlpha = 1;
}

const LEFTWARDS = /[\u0590-\u08ff]/;
/** Names, each with a rim of the ground so that a line under it does not cut it. */
export function paintLabels(pen: CanvasRenderingContext2D, v: Held, labels: Iterable<{ label: Label; alpha: number }>, colors: Colors): void {
  inWindow(pen, v);
  pen.textBaseline = "middle";
  pen.lineJoin = "round";
  pen.strokeStyle = colors.bg;
  let font = "";
  for (const { label: l, alpha } of labels) {
    const [x, y] = [v.x + l.x * v.k + l.dx, v.y + l.y * v.k + l.dy];
    if (alpha <= 0.01 || y < -20 || y > v.h + 20 || (l.left ? x < 0 || x - l.w > v.w : x > v.w || x + l.w < 0)) continue;
    const now = `${l.bold ? 500 : 400} ${l.px}px ${colors.font}`;
    if (now !== font) pen.font = font = now;
    pen.direction = LEFTWARDS.test(l.text) ? "rtl" : "ltr";
    pen.textAlign = l.left ? "right" : "left";
    pen.globalAlpha = alpha;
    pen.lineWidth = 4.5;
    pen.strokeText(l.text, x, y);
    pen.globalAlpha = alpha * l.alpha;
    pen.fillStyle = l.color;
    pen.fillText(l.text, x, y);
  }
  pen.globalAlpha = 1;
}
