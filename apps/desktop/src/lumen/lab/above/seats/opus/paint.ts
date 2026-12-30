// The round tree on a canvas, grown from ../../paint.ts: the same curve, the same dots, and over them light that runs along the
// branches, with a sign of its own on each place it reaches. What is not touched steps back and stays the tree it was.

import type { Colors } from "../../colors";
import { outAt, wayOf, type Frame, type Point, type Ring, type Seat } from "../../round";
import { spotAt, type Eye } from "./eye";
import type { Light } from "./light";
import type { Kind } from "./stops";

export type Sign = Kind | "you" | "soft" | "cool";
export interface Mark {
  sign: Sign;
  /** The new thing grows here. */
  source?: boolean;
  /** The person leaves it out: its light is gone, its place is kept. */
  out?: boolean;
}
export interface Ray {
  light: Light;
  /** How far it has come, in radii of the tree. */
  head: number;
  /** 0 to 1. */
  strong: number;
}
export interface Scene {
  ring: Ring;
  seats: ReadonlyMap<string, Seat>;
  hues: Readonly<Record<string, number>>;
  frame: Frame;
  eye: Eye;
  colors: Colors;
  marks: ReadonlyMap<string, Mark>;
  /** When light reaches each of them; one that is not in it is lit from the beginning. */
  reach: ReadonlyMap<string, number>;
  head: number;
  rays: readonly Ray[];
  /** What is looked at now: the rest of what is touched steps back too. */
  only: ReadonlySet<string> | null;
  /** 0: the tree as it is; 1: all that is not touched has stepped back. */
  hush: number;
  /** Nothing but the names of these; null: as many as find room. */
  named: ReadonlySet<string> | null;
  /** The area one looks into: the others step back, and only it says all its names. */
  within: string | null;
  at: string | null;
  over: string | null;
  size: { w: number; h: number };
  letters: number;
}

const FULL = Math.PI * 2;
export const NAMES_FROM = 1.35;
const mix = (a: number, b: number, s: number) => a + (b - a) * s;

/** The part of a curve from its beginning up to `s`. */
function part(path: Path2D, p: Point, c: Point, d: Point, q: Point, s: number): Point {
  const m = (a: Point, b: Point) => ({ x: mix(a.x, b.x, s), y: mix(a.y, b.y, s) });
  const [pc, cd, dq] = [m(p, c), m(c, d), m(d, q)];
  const [l, r] = [m(pc, cd), m(cd, dq)];
  const end = m(l, r);
  path.moveTo(p.x, p.y);
  path.bezierCurveTo(pc.x, pc.y, l.x, l.y, end.x, end.y);
  return end;
}

export function paint(pen: CanvasRenderingContext2D, s: Scene): ReadonlyMap<string, Point> {
  const { ring, frame, eye, colors, marks, size, only, hush } = s;
  pen.clearRect(0, 0, size.w, size.h);
  const near = Math.pow(Math.max(1, eye.z), 0.3);
  const spots = new Map<string, Point>();
  for (const [id, seat] of s.seats) spots.set(id, spotAt(seat, ring.deep, frame, eye));
  const way = new Set([...(s.at ? wayOf(ring, s.at) : []), ...(s.over ? wayOf(ring, s.over) : [])]);
  const hueOf = (id: string) => s.hues[ring.areaOf.get(id) ?? ""] ?? 200;
  /** What lies in another area than the one looked into. */
  const far = (id: string) => (s.within && id !== ring.middle && ring.areaOf.get(id) !== s.within ? 0.32 : 1);
  const [mx, my] = [frame.cx + eye.x, frame.cy + eye.y];
  const wide = frame.r * eye.z;
  /** The two points that bend the line of a place, first the one at what it hangs on. */
  const bend = (id: string, up: string): [Point, Point] => {
    const [u, v] = [s.seats.get(up)!, s.seats.get(id)!];
    const m = ((outAt(u.d, ring.deep) + outAt(v.d, ring.deep)) / 2) * wide;
    return [{ x: mx + Math.cos(u.a + eye.a) * m, y: my + Math.sin(u.a + eye.a) * m }, { x: mx + Math.cos(v.a + eye.a) * m, y: my + Math.sin(v.a + eye.a) * m }];
  };

  // ---------- the tree ----------
  const strokes = new Map<string, { color: string; alpha: number; wide: number; path: Path2D }>();
  const line = (color: string, alpha: number, thick: number) => {
    const key = `${color}|${alpha}|${thick}`;
    let stroke = strokes.get(key);
    if (!stroke) strokes.set(key, (stroke = { color, alpha, wide: thick, path: new Path2D() }));
    return stroke.path;
  };
  for (const [id, seat] of s.seats) {
    const place = ring.places.get(id)!;
    if (place.up === null) continue;
    const [p, q] = [spots.get(place.up)!, spots.get(id)!];
    if (eye.z > 1 && outside(p, q, size, wide * 0.2)) continue;
    const mark = marks.get(id);
    const fresh = mark?.sign === "new" && !mark.out;
    const full = place.state === "kept" ? 0.85 : place.state === "empty" ? 0.35 : 0.5;
    const alpha = fresh ? (only && !only.has(id) ? 0.5 : 0.95) : way.has(id) ? Math.max(0.55, full) : mix(full, full * 0.3, hush);
    const shown = way.has(id) ? alpha : alpha * far(id);
    const color = fresh ? colors.hot : place.state === "empty" ? colors.dim : colors.line(hueOf(id));
    const path = line(color, Math.round(shown * 100) / 100, near * (way.has(id) ? 2.2 : fresh ? 1.5 : seat.d < 2 ? 2.2 : 1));
    const [c, d] = bend(id, place.up);
    path.moveTo(p.x, p.y);
    path.bezierCurveTo(c.x, c.y, d.x, d.y, q.x, q.y);
  }
  for (const { color, alpha, wide: thick, path } of strokes.values()) {
    pen.strokeStyle = color;
    pen.globalAlpha = alpha;
    pen.lineWidth = thick;
    pen.stroke(path);
  }

  // ---------- the light ----------
  pen.lineCap = "round";
  for (const ray of s.rays) {
    for (const b of ray.light.beams) {
      const u = Math.min(1, (ray.head - b.at) / Math.max(0.001, b.long));
      const up = ring.places.get(b.id)?.up;
      if (u <= 0 || !up || !s.seats.has(b.id)) continue;
      const [p, q] = [spots.get(up)!, spots.get(b.id)!];
      if (outside(p, q, size, wide * 0.2)) continue;
      const [c, d] = bend(b.id, up);
      const path = new Path2D();
      const tip = b.inward ? part(path, q, d, c, p, u) : part(path, p, c, d, q, u);
      const color = b.bad && !b.inward ? colors.bad : b.inward ? colors.hot : colors.line(hueOf(b.id));
      const thick = Math.min(4.2, 1.1 + 0.42 * Math.sqrt(b.load)) * Math.min(near, 1.35);
      pen.strokeStyle = color;
      pen.globalAlpha = 0.16 * ray.strong;
      pen.lineWidth = thick * 3.6 + 2;
      pen.stroke(path);
      pen.globalAlpha = 0.95 * ray.strong;
      pen.lineWidth = thick;
      pen.stroke(path);
      if (u < 1) {
        pen.fillStyle = colors.hot;
        pen.globalAlpha = 0.25 * ray.strong;
        dot(pen, tip, thick * 2.6);
        pen.globalAlpha = ray.strong;
        dot(pen, tip, thick * 0.95);
      }
    }
  }
  pen.lineCap = "butt";

  // ---------- the places ----------
  const last: [string, Point, Mark][] = [];
  for (const [id, q] of spots) {
    if (eye.z > 1 && outside(q, q, size, 24)) continue;
    const mark = marks.get(id);
    if (mark) {
      last.push([id, q, mark]);
      if (mark.sign !== "new") continue;
    }
    const place = ring.places.get(id)!;
    const open = place.state === "open";
    const fresh = mark?.sign === "new";
    const r = (open ? 4.6 : Math.max(1.7, 3.6 - s.seats.get(id)!.d * 0.45)) * near;
    pen.globalAlpha = fresh ? 1 : mix(1, 0.26, hush) * far(id);
    if (place.state === "empty") {
      pen.fillStyle = colors.bg;
      dot(pen, q, r);
      pen.strokeStyle = colors.dim;
      pen.lineWidth = 1;
      pen.stroke();
      continue;
    }
    if (fresh) continue;
    pen.fillStyle = open ? colors.you : colors.line(hueOf(id));
    dot(pen, q, r);
  }
  const heavy = (m: Mark) => (m.source ? 3 : m.sign === "clash" ? 2 : 1);
  for (const [id, q, mark] of last.sort((a, b) => heavy(a[2]) - heavy(b[2]))) {
    const since = s.reach.has(id) ? Math.min(1, Math.max(0, (s.head - s.reach.get(id)!) / 0.22)) : 1;
    sign(pen, q, mark, { color: colors.line(hueOf(id)), colors, near: Math.min(near, 1.4), since, faint: !!only && !only.has(id), open: ring.places.get(id)!.state === "open" });
  }
  pen.globalAlpha = 1;
  const here = s.at ? spots.get(s.at) : undefined;
  if (here) {
    pen.beginPath();
    pen.arc(here.x, here.y, 10, 0, FULL);
    pen.strokeStyle = colors.ink;
    pen.globalAlpha = mix(1, 0.55, hush);
    pen.lineWidth = 2;
    pen.stroke();
    pen.globalAlpha = 1;
  }
  if (eye.z >= NAMES_FROM || s.named) names(pen, s, spots);
  return spots;
}

function dot(pen: CanvasRenderingContext2D, p: Point, r: number): void {
  pen.beginPath();
  pen.arc(p.x, p.y, r, 0, FULL);
  pen.fill();
}

/** Four signs told apart by their form, for a hue here means an area: a full red one with a halo, a full one, an empty one, a cross. */
function sign(pen: CanvasRenderingContext2D, q: Point, mark: Mark, k: { color: string; colors: Colors; near: number; since: number; faint: boolean; open: boolean }): void {
  const { colors, near, since } = k;
  const show = k.faint ? 0.4 : 1;
  const grown = since < 1 ? since * (1.7 - 0.7 * since) : 1;
  if (mark.out) {
    pen.globalAlpha = 0.8 * show;
    pen.fillStyle = colors.bg;
    dot(pen, q, 4.5 * near);
    pen.strokeStyle = colors.dim;
    pen.lineWidth = 1.5;
    pen.stroke();
    return;
  }
  const color = mark.sign === "clash" ? colors.bad : mark.sign === "you" ? colors.you : mark.sign === "soft" ? colors.hot : mark.sign === "cool" ? colors.cool : mark.sign === "new" ? (k.open && !mark.source ? colors.you : colors.hot) : k.color;
  if (since <= 0) {
    pen.globalAlpha = 0.3;
    pen.fillStyle = k.color;
    return dot(pen, q, 2.2 * near);
  }
  pen.fillStyle = pen.strokeStyle = color;
  if (mark.source || mark.sign === "clash") {
    const wide = mark.source ? 19 : 17;
    const glow = pen.createRadialGradient(q.x, q.y, 0, q.x, q.y, wide * near);
    glow.addColorStop(0, color);
    glow.addColorStop(1, "transparent");
    pen.globalAlpha = 0.42 * show * grown;
    pen.fillStyle = glow;
    dot(pen, q, wide * near);
    pen.fillStyle = color;
  }
  if (mark.sign === "clash") {
    // an area may be red of its own: what cannot stay has a ring of its own as well
    pen.globalAlpha = 0.9 * show * grown;
    pen.lineWidth = 1.6;
    pen.beginPath();
    pen.arc(q.x, q.y, 12.5 * near * (2 - grown), 0, FULL);
    pen.stroke();
  }
  pen.globalAlpha = show;
  if (mark.sign === "again") {
    pen.fillStyle = colors.bg;
    dot(pen, q, 4.4 * near * grown);
    pen.lineWidth = 2 * near;
    pen.stroke();
  } else if (mark.sign === "helps") {
    const r = 5.4 * near * grown;
    pen.beginPath();
    pen.moveTo(q.x - r, q.y);
    pen.lineTo(q.x + r, q.y);
    pen.moveTo(q.x, q.y - r);
    pen.lineTo(q.x, q.y + r);
    pen.strokeStyle = colors.bg;
    pen.lineWidth = 6 * near;
    pen.stroke();
    pen.strokeStyle = color;
    pen.lineWidth = 2.6 * near;
    pen.stroke();
  } else dot(pen, q, (mark.source ? 6.5 : mark.sign === "clash" ? 7.5 : mark.sign === "new" ? (k.open ? 4.6 : 3.4) : mark.sign === "changes" ? 4.8 : 6.5) * near * grown);
}

const outside = (p: Point, q: Point, size: { w: number; h: number }, by: number): boolean =>
  Math.max(p.x, q.x) < -by || Math.min(p.x, q.x) > size.w + by || Math.max(p.y, q.y) < -by || Math.min(p.y, q.y) > size.h + by;

/** The nearest to the middle first, then what is lit or open: a name that would lie on another stays away. */
function names(pen: CanvasRenderingContext2D, s: Scene, spots: ReadonlyMap<string, Point>): void {
  const { ring, size, colors, letters, marks, named, eye } = s;
  interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
  }
  const taken = new Map<string, Box[]>();
  const CELL = 90;
  const cells = (b: Box): string[] => {
    const out: string[] = [];
    for (let x = Math.floor(b.x / CELL); x <= Math.floor((b.x + b.w) / CELL); x++) for (let y = Math.floor(b.y / CELL); y <= Math.floor((b.y + b.h) / CELL); y++) out.push(`${x},${y}`);
    return out;
  };
  const rank = (id: string) => (id === s.over ? -3 : marks.has(id) ? -1 : s.seats.get(id)!.d * 2 - (ring.places.get(id)!.state === "open" ? 1 : 0));
  const all = [...spots].filter(([id, p]) => (!named || named.has(id)) && (!s.within || id === s.over || s.seats.get(id)!.d === 1 || ring.areaOf.get(id) === s.within) && p.x > -40 && p.x < size.w + 40 && p.y > 0 && p.y < size.h).sort(([a], [b]) => rank(a) - rank(b));
  pen.textBaseline = "middle";
  pen.lineJoin = "round";
  for (const [id, p] of all) {
    const [place, seat, mark] = [ring.places.get(id)!, s.seats.get(id)!, marks.get(id)];
    if (place.up === null) continue;
    const px = seat.d === 1 ? letters * 1.35 : seat.d === 2 ? letters * 1.12 : letters;
    pen.font = `${seat.d < 3 || mark ? 500 : 400} ${px}px ${colors.font}`;
    const left = Math.cos(seat.a + eye.a) < 0;
    const off = mark ? 13 : 9;
    const w = pen.measureText(place.name).width;
    // where only the way to a place is named, the light runs there: its names stand over it
    const y = named ? p.y - px * 1.15 : p.y;
    const from = named ? (left ? p.x + 4 : p.x - 4) : left ? p.x - off : p.x + off;
    const box = { x: left ? from - w : from, y: y - px * 0.62, w, h: px * 1.24 };
    const at = cells(box);
    if (at.some((c) => taken.get(c)?.some((b) => box.x < b.x + b.w + 6 && b.x < box.x + box.w + 6 && box.y < b.y + b.h && b.y < box.y + box.h))) continue;
    for (const c of at) taken.set(c, [...(taken.get(c) ?? []), box]);
    pen.globalAlpha = named || mark || id === s.over ? 1 : mix(1, 0.5, s.hush);
    pen.textAlign = left ? "right" : "left";
    pen.lineWidth = 4;
    pen.strokeStyle = colors.bg;
    pen.strokeText(place.name, from, y);
    pen.fillStyle = mark?.sign === "clash" ? colors.bad : place.state === "empty" ? colors.dim : place.state === "open" ? colors.you : seat.d === 1 ? colors.name(s.hues[id] ?? 200) : colors.ink;
    pen.fillText(place.name, from, y);
  }
  pen.globalAlpha = 1;
}
