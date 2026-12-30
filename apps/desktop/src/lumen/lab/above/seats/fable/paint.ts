// The round tree on a canvas, as ../../paint.ts draws it, and on it the light of something new: lit branches from where it
// grows to all it touches, a mark of its kind on each touched place, and what a pointed place rests on.

import type { Colors } from "../../colors";
import { outAt, spotAt, wayOf, type Eye, type Frame, type Point, type Ring, type Seat } from "../../round";
import type { Beam, Mark } from "./light";

export interface Glow {
  origin: string | null;
  beams: ReadonlyMap<string, Beam>;
  marks: ReadonlyMap<string, Mark>;
  far: ReadonlyMap<string, number>;
  /** How far the light has come, in steps from where it begins; Infinity once it stands. */
  came: number;
  /** The one that is being read. */
  focus: string | null;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** It has a ground of its own: names give way to it, and the tree does not step back. */
  own?: boolean;
}
export interface Tied {
  id: string;
  /** The pointed place rests on it; otherwise it rests on the pointed one. */
  on: boolean;
}
export interface Scene {
  ring: Ring;
  seats: ReadonlyMap<string, Seat>;
  hues: Readonly<Record<string, number>>;
  frame: Frame;
  eye: Eye;
  colors: Colors;
  /** Lit, each in its own colour; the rest steps back while there is one. */
  lit: ReadonlyMap<string, string>;
  glow?: Glow | null;
  /** What the pointed place is tied to. */
  ties?: readonly Tied[];
  /** Where words stand over the tree: no name is drawn under them, and near, the tree steps back there. */
  keep?: readonly Box[];
  /** Where the person stands, and what is pointed at. */
  at: string | null;
  over: string | null;
  /** A small one in a corner: thin lines, no names. */
  small?: boolean;
  /** Px of its window. */
  size: { w: number; h: number };
  /** Px of a name's letters where one is near enough to read them. */
  letters: number;
}

const FULL = Math.PI * 2;
/** From this nearness on places say their names, as many as find room. */
export const NAMES_FROM = 1.35;
const unit = (n: number) => Math.min(1, Math.max(0, n));

export function paint(pen: CanvasRenderingContext2D, s: Scene): ReadonlyMap<string, Point> {
  const { ring, frame, eye, colors, lit, small, size } = s;
  const glow = s.glow ?? null;
  pen.clearRect(0, 0, size.w, size.h);
  const near = Math.pow(eye.z, 0.3);
  const spots = new Map<string, Point>();
  for (const [id, seat] of s.seats) spots.set(id, spotAt(seat, ring.deep, frame, eye));
  const way = new Set([...(s.at ? wayOf(ring, s.at) : []), ...(s.over ? wayOf(ring, s.over) : [])]);
  const hueOf = (id: string) => s.hues[ring.areaOf.get(id) ?? ""] ?? 200;
  const [mx, my] = [frame.cx + eye.x, frame.cy + eye.y];
  const quiet = lit.size > 0 || !!glow;
  const seen = (q: Point, by: number) => eye.z === 1 || !outside(q, q, size, by);
  /** The branch from a place to what it hangs on: the tree's one curve. */
  const curve = (path: Path2D, id: string, seat: Seat): void => {
    const up = ring.places.get(id)!.up;
    if (up === null) return;
    const [p, q, above] = [spots.get(up)!, spots.get(id)!, s.seats.get(up)!];
    if (eye.z > 1 && outside(p, q, size, frame.r * eye.z * 0.2)) return;
    const m = ((outAt(above.d, ring.deep) + outAt(seat.d, ring.deep)) / 2) * frame.r * eye.z;
    path.moveTo(p.x, p.y);
    path.bezierCurveTo(mx + Math.cos(above.a) * m, my + Math.sin(above.a) * m, mx + Math.cos(seat.a) * m, my + Math.sin(seat.a) * m, q.x, q.y);
  };
  interface Stroke {
    color: string;
    alpha: number;
    wide: number;
    path: Path2D;
  }
  const into = (all: Map<string, Stroke>, color: string, alpha: number, wide: number): Path2D => {
    const key = `${color}|${alpha}|${wide}`;
    let stroke = all.get(key);
    if (!stroke) all.set(key, (stroke = { color, alpha, wide, path: new Path2D() }));
    return stroke.path;
  };

  // lines of one look are one stroke: a design of thousands of places is a few dozen of them
  const strokes = new Map<string, Stroke>();
  for (const [id, seat] of s.seats) {
    const place = ring.places.get(id)!;
    if (place.up === null) continue;
    const mark = glow?.marks.get(id);
    const fresh = mark === "new";
    const on = !quiet || lit.has(id) || fresh;
    const color = fresh ? colors.hot : place.state === "empty" ? colors.dim : colors.line(hueOf(id));
    const alpha = fresh ? 0.95 : on || way.has(id) ? (place.state === "kept" ? 0.85 : place.state === "empty" ? 0.35 : 0.5) : glow ? 0.26 : 0.16;
    const wide = (small ? 0.6 : near) * (way.has(id) ? 2.4 : fresh ? 1.6 : seat.d < 2 ? 2.2 : 1);
    curve(into(strokes, color, alpha, wide), id, seat);
  }
  pen.lineCap = "round";
  for (const { color, alpha, wide, path } of strokes.values()) {
    pen.strokeStyle = color;
    pen.globalAlpha = alpha;
    pen.lineWidth = wide;
    pen.stroke(path);
  }

  // the light: wide where many are reached through a branch, and red where a branch leads to nothing but clashes
  if (glow) {
    const beams = new Map<string, Stroke>();
    // its glow is one stroke for the trunk and one for the twigs: where two branches meet, it is no brighter
    const [trunk, twigs] = [new Path2D(), new Path2D()];
    for (const [id, beam] of glow.beams) {
      const seat = s.seats.get(id);
      const there = Math.round(unit(glow.came - (beam.far - 1)) * 8) / 8;
      if (!seat || !there) continue;
      const wide = (small ? 0.5 : near) * (0.8 + 0.72 * Math.sqrt(beam.n));
      curve(into(beams, beam.bad === beam.n ? colors.bad : colors.hot, there, Math.round(wide * 4) / 4), id, seat);
      if (!small && there > 0.5) curve(beam.n > 5 ? trunk : twigs, id, seat);
    }
    pen.strokeStyle = colors.cool;
    pen.globalAlpha = 0.11;
    pen.lineWidth = near * 15;
    pen.stroke(trunk);
    pen.lineWidth = near * 7;
    pen.stroke(twigs);
    for (const { color, alpha, wide, path } of beams.values()) {
      pen.strokeStyle = color;
      pen.globalAlpha = 0.94 * alpha;
      pen.lineWidth = wide;
      pen.stroke(path);
    }
  }

  for (const [id, q] of spots) {
    if (!seen(q, 20) || glow?.marks.has(id)) continue;
    const [place, light] = [ring.places.get(id)!, lit.get(id)];
    const open = place.state === "open";
    const r = (light ? (small ? 4 : 7) : open ? (small ? 2.2 : 4.6) : small ? 1 : Math.max(1.7, 3.6 - s.seats.get(id)!.d * 0.45)) * (light ? Math.min(near, 1.3) : near);
    pen.globalAlpha = !quiet || light ? 1 : glow ? 0.32 : 0.25;
    pen.beginPath();
    pen.arc(q.x, q.y, r, 0, FULL);
    if (place.state === "empty" && !light) {
      if (small) continue;
      pen.fillStyle = colors.bg;
      pen.fill();
      pen.strokeStyle = colors.dim;
      pen.lineWidth = 1;
      pen.stroke();
      continue;
    }
    pen.fillStyle = light ?? (open ? colors.you : colors.line(hueOf(id)));
    pen.fill();
  }

  if (glow) marks(pen, s, glow, spots, seen, near);
  if (s.ties?.length && s.over && !small) ties(pen, s, spots, mx, my);
  pen.globalAlpha = 1;
  const here = s.at ? spots.get(s.at) : undefined;
  if (here) {
    pen.beginPath();
    pen.arc(here.x, here.y, small ? 5 : 10, 0, FULL);
    pen.strokeStyle = colors.ink;
    pen.lineWidth = small ? 1.5 : 2;
    pen.stroke();
  }
  // near, the tree runs under the words at the corners: there it steps back, on its own ground
  if (!small && eye.z > 1 && s.keep?.length) {
    pen.fillStyle = pen.shadowColor = colors.bg;
    pen.shadowBlur = 26;
    pen.globalAlpha = 0.9;
    for (const b of s.keep) {
      if (b.own) continue;
      pen.beginPath();
      if (pen.roundRect) pen.roundRect(b.x - 12, b.y - 8, b.w + 24, b.h + 16, 16);
      else pen.rect(b.x - 12, b.y - 8, b.w + 24, b.h + 16);
      pen.fill();
    }
    pen.shadowBlur = 0;
    pen.globalAlpha = 1;
  }

  if (!small && eye.z >= NAMES_FROM) names(pen, s, spots);
  return spots;
}

/** The colour a kind is said in: red-pink what cannot stand, amber what waits for the person's eye, the rest in the light's own. */
export const toneOf = (mark: Mark, colors: Colors): string => (mark === "clash" ? colors.bad : mark === "again" ? colors.you : mark === "new" ? colors.hot : mark === "out" ? colors.dim : colors.cool);

/** A mark on each touched place, as large as it weighs: a clash the largest and haloed, to look again a ring, a change a dot,
 *  a help a small one. They come up as the light reaches them. */
function marks(pen: CanvasRenderingContext2D, s: Scene, glow: Glow, spots: ReadonlyMap<string, Point>, seen: (q: Point, by: number) => boolean, near: number): void {
  const { colors, small } = s;
  const k = small ? 0.42 : Math.min(near, 1.35);
  const ring = (q: Point, r: number, color: string, alpha: number, wide: number) => {
    pen.beginPath();
    pen.arc(q.x, q.y, r, 0, FULL);
    pen.globalAlpha = alpha;
    pen.strokeStyle = color;
    pen.lineWidth = wide;
    pen.stroke();
  };
  const dot = (q: Point, r: number, color: string, alpha = 1) => {
    pen.beginPath();
    pen.arc(q.x, q.y, r, 0, FULL);
    pen.globalAlpha = alpha;
    pen.fillStyle = color;
    pen.fill();
  };
  // the weighty ones last, on top
  const order: Record<Mark, number> = { out: 0, helps: 1, changes: 2, new: 3, again: 4, clash: 5 };
  const all = [...glow.marks].sort(([, a], [, b]) => order[a] - order[b]);
  for (const [id, mark] of all) {
    const q = spots.get(id);
    if (!q || !seen(q, 30)) continue;
    const up = unit(glow.came - (glow.far.get(id) ?? 0));
    if (!up) {
      dot(q, 2 * k, colors.dim, 0.5);
      continue;
    }
    // a little past its size, then back to it
    const g = k * (up < 1 ? 0.3 + up * 0.95 : 1);
    const color = toneOf(mark, colors);
    if (mark === "out") {
      dot(q, 4.6 * g, colors.bg);
      ring(q, 4.6 * g, colors.dim, 0.8, 1);
    } else if (mark === "clash") {
      if (!small) ring(q, 12.5 * g, color, 0.32, 1.2);
      dot(q, 7.6 * g, color);
    } else if (mark === "again") {
      dot(q, 6 * g, colors.bg);
      ring(q, 5.4 * g, color, 1, small ? 1.2 : 2.2);
    } else if (mark === "changes") dot(q, 5.2 * g, color);
    else if (mark === "helps") dot(q, 3.3 * g, color, 0.95);
    else {
      const open = s.ring.places.get(id)!.state === "open";
      dot(q, (open ? 5 : 3.8) * g, open ? colors.you : color);
    }
  }
  // where the light begins it stands in rings of its own
  const from = glow.origin ? spots.get(glow.origin) : undefined;
  if (from && !small && glow.marks.get(glow.origin!) !== "out") {
    ring(from, 9 * k, colors.hot, 0.75, 1.2);
    ring(from, 15 * k, colors.hot, 0.34, 1);
    ring(from, 22 * k, colors.hot, 0.14, 1);
  }
  const read = glow.focus ? spots.get(glow.focus) : undefined;
  if (read && !small) {
    const color = toneOf(glow.marks.get(glow.focus!) ?? "changes", colors);
    ring(read, 14 * k, color, 0.9, 1.2);
    ring(read, 20 * k, color, 0.3, 1);
  }
  pen.globalAlpha = 1;
}

/** From the pointed place to all it rests on, and from all that rests on it: through the inside of the ring, where no branch runs along. */
function ties(pen: CanvasRenderingContext2D, s: Scene, spots: ReadonlyMap<string, Point>, mx: number, my: number): void {
  const from = spots.get(s.over!);
  if (!from) return;
  pen.strokeStyle = s.colors.cool;
  pen.lineWidth = 1.3;
  for (const tie of s.ties!) {
    const to = spots.get(tie.id);
    if (!to) continue;
    const [hx, hy] = [(from.x + to.x) / 2, (from.y + to.y) / 2];
    pen.globalAlpha = 0.8;
    pen.setLineDash(tie.on ? [] : [5, 4]);
    pen.beginPath();
    pen.moveTo(from.x, from.y);
    pen.quadraticCurveTo(hx + (mx - hx) * 0.45, hy + (my - hy) * 0.45, to.x, to.y);
    pen.stroke();
    pen.setLineDash([]);
    pen.beginPath();
    pen.arc(to.x, to.y, 6.5, 0, FULL);
    pen.stroke();
  }
  pen.globalAlpha = 1;
}

const outside = (p: Point, q: Point, size: { w: number; h: number }, by: number): boolean =>
  Math.max(p.x, q.x) < -by || Math.min(p.x, q.x) > size.w + by || Math.max(p.y, q.y) < -by || Math.min(p.y, q.y) > size.h + by;

/** What the new thing touches first, then the nearest to the middle, then what is lit or open: a name that would lie on
 *  another stays away. The one being read says its name in its note. */
function names(pen: CanvasRenderingContext2D, s: Scene, spots: ReadonlyMap<string, Point>): void {
  const { ring, size, colors, letters, lit } = s;
  const glow = s.glow ?? null;
  const tied = new Set(s.ties?.map((x) => x.id));
  const quiet = lit.size > 0 || !!glow;
  const taken = new Map<string, Box[]>();
  const CELL = 90;
  const cells = (b: Box): string[] => {
    const out: string[] = [];
    for (let x = Math.floor(b.x / CELL); x <= Math.floor((b.x + b.w) / CELL); x++) for (let y = Math.floor(b.y / CELL); y <= Math.floor((b.y + b.h) / CELL); y++) out.push(`${x},${y}`);
    return out;
  };
  for (const b of s.keep ?? []) for (const c of cells(b)) taken.set(c, [...(taken.get(c) ?? []), b]);
  const weight = (id: string): number => {
    const mark = glow?.marks.get(id);
    if (id === s.over) return -9;
    if (mark === "clash") return -8;
    if (tied.has(id)) return -7;
    if (mark && mark !== "out") return -6;
    if (lit.has(id)) return -5;
    return s.seats.get(id)!.d * 2 - (ring.places.get(id)!.state === "open" ? 1 : 0);
  };
  const all = [...spots].filter(([, p]) => p.x > -40 && p.x < size.w + 40 && p.y > 0 && p.y < size.h).sort(([a], [b]) => weight(a) - weight(b));
  pen.textBaseline = "middle";
  pen.lineJoin = "round";
  for (const [id, p] of all) {
    const [place, seat] = [ring.places.get(id)!, s.seats.get(id)!];
    if (place.up === null || id === glow?.focus) continue;
    const mark = glow?.marks.get(id);
    const told = !!mark && mark !== "out";
    const px = seat.d === 1 ? letters * 1.35 : seat.d === 2 ? letters * 1.12 : letters;
    pen.font = `${seat.d < 3 || told ? 500 : 400} ${px}px ${colors.font}`;
    const left = Math.cos(seat.a) < 0;
    const gap = told ? 13 : 9;
    const w = pen.measureText(place.name).width;
    const box = { x: left ? p.x - w - gap : p.x + gap, y: p.y - px * 0.62, w, h: px * 1.24 };
    const at = cells(box);
    if (at.some((c) => taken.get(c)?.some((b) => box.x < b.x + b.w + 6 && b.x < box.x + box.w + 6 && box.y < b.y + b.h && b.y < box.y + box.h))) continue;
    for (const c of at) taken.set(c, [...(taken.get(c) ?? []), box]);
    pen.globalAlpha = quiet && !lit.has(id) && !told && !tied.has(id) && id !== s.over ? 0.45 : 1;
    pen.textAlign = left ? "right" : "left";
    pen.lineWidth = 4;
    pen.strokeStyle = colors.bg;
    const x = left ? p.x - gap : p.x + gap;
    pen.strokeText(place.name, x, p.y);
    pen.fillStyle = mark === "clash" ? colors.bad : mark === "again" ? colors.you : mark === "new" ? colors.hot : place.state === "empty" ? colors.dim : place.state === "open" ? colors.you : seat.d === 1 ? colors.name(s.hues[id] ?? 200) : colors.ink;
    pen.fillText(place.name, x, p.y);
  }
  pen.globalAlpha = 1;
}
