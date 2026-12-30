// The round tree on a canvas: one curve from each place to what it hangs on, a dot for each place. Decided is a full line,
// proposed a fainter one, open a large warm dot, unwritten an empty one. Names are no part of it but the ones that come as one goes nearer.

import type { Colors } from "./colors";
import { outAt, spotAt, wayOf, type Eye, type Frame, type Point, type Ring, type Seat } from "./round";

export interface Scene {
  ring: Ring;
  seats: ReadonlyMap<string, Seat>;
  hues: Readonly<Record<string, number>>;
  frame: Frame;
  eye: Eye;
  colors: Colors;
  /** Lit, each in its own colour; the rest steps back while there is one. */
  lit: ReadonlyMap<string, string>;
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

export function paint(pen: CanvasRenderingContext2D, s: Scene): ReadonlyMap<string, Point> {
  const { ring, frame, eye, colors, lit, small, size } = s;
  pen.clearRect(0, 0, size.w, size.h);
  const near = Math.pow(eye.z, 0.3);
  const spots = new Map<string, Point>();
  for (const [id, seat] of s.seats) spots.set(id, spotAt(seat, ring.deep, frame, eye));
  const way = new Set([...(s.at ? wayOf(ring, s.at) : []), ...(s.over ? wayOf(ring, s.over) : [])]);
  const hueOf = (id: string) => s.hues[ring.areaOf.get(id) ?? ""] ?? 200;
  const [mx, my] = [frame.cx + eye.x, frame.cy + eye.y];

  // lines of one look are one stroke: a design of thousands of places is a few dozen of them
  const strokes = new Map<string, { color: string; alpha: number; wide: number; path: Path2D }>();
  for (const [id, seat] of s.seats) {
    const place = ring.places.get(id)!;
    if (place.up === null) continue;
    const [p, q] = [spots.get(place.up)!, spots.get(id)!];
    const up = s.seats.get(place.up)!;
    if (eye.z > 1 && outside(p, q, size, frame.r * eye.z * 0.2)) continue;
    const on = !lit.size || lit.has(id);
    const color = place.state === "empty" ? colors.dim : colors.line(hueOf(id));
    const alpha = (on || way.has(id) ? (place.state === "kept" ? 0.85 : place.state === "empty" ? 0.35 : 0.5) : 0.16) * 1;
    const wide = (small ? 0.6 : near) * (way.has(id) ? 2.4 : seat.d < 2 ? 2.2 : 1);
    const key = `${color}|${alpha}|${wide}`;
    let stroke = strokes.get(key);
    if (!stroke) strokes.set(key, (stroke = { color, alpha, wide, path: new Path2D() }));
    const m = ((outAt(up.d, ring.deep) + outAt(seat.d, ring.deep)) / 2) * frame.r * eye.z;
    stroke.path.moveTo(p.x, p.y);
    stroke.path.bezierCurveTo(mx + Math.cos(up.a) * m, my + Math.sin(up.a) * m, mx + Math.cos(seat.a) * m, my + Math.sin(seat.a) * m, q.x, q.y);
  }
  for (const { color, alpha, wide, path } of strokes.values()) {
    pen.strokeStyle = color;
    pen.globalAlpha = alpha;
    pen.lineWidth = wide;
    pen.stroke(path);
  }
  for (const [id, q] of spots) {
    if (eye.z > 1 && outside(q, q, size, 20)) continue;
    const [place, light] = [ring.places.get(id)!, lit.get(id)];
    const open = place.state === "open";
    const r = (light ? (small ? 4 : 7) : open ? (small ? 2.2 : 4.6) : small ? 1 : Math.max(1.7, 3.6 - s.seats.get(id)!.d * 0.45)) * (light ? Math.min(near, 1.3) : near);
    pen.globalAlpha = !lit.size || light ? 1 : 0.25;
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
  pen.globalAlpha = 1;
  const here = s.at ? spots.get(s.at) : undefined;
  if (here) {
    pen.beginPath();
    pen.arc(here.x, here.y, small ? 5 : 10, 0, FULL);
    pen.strokeStyle = colors.ink;
    pen.lineWidth = small ? 1.5 : 2;
    pen.stroke();
  }
  if (!small && eye.z >= NAMES_FROM) names(pen, s, spots);
  return spots;
}

const outside = (p: Point, q: Point, size: { w: number; h: number }, by: number): boolean =>
  Math.max(p.x, q.x) < -by || Math.min(p.x, q.x) > size.w + by || Math.max(p.y, q.y) < -by || Math.min(p.y, q.y) > size.h + by;

/** The nearest to the middle first, then what is lit or open: a name that would lie on another stays away. */
function names(pen: CanvasRenderingContext2D, s: Scene, spots: ReadonlyMap<string, Point>): void {
  const { ring, size, colors, letters, lit } = s;
  const taken = new Map<string, { x: number; y: number; w: number; h: number }[]>();
  const CELL = 90;
  const cells = (b: { x: number; y: number; w: number; h: number }): string[] => {
    const out: string[] = [];
    for (let x = Math.floor(b.x / CELL); x <= Math.floor((b.x + b.w) / CELL); x++) for (let y = Math.floor(b.y / CELL); y <= Math.floor((b.y + b.h) / CELL); y++) out.push(`${x},${y}`);
    return out;
  };
  const rank = (id: string) => (id === s.over ? -2 : lit.has(id) ? -1 : s.seats.get(id)!.d * 2 - (ring.places.get(id)!.state === "open" ? 1 : 0));
  const all = [...spots].filter(([, p]) => p.x > -40 && p.x < size.w + 40 && p.y > 0 && p.y < size.h).sort(([a], [b]) => rank(a) - rank(b));
  pen.textBaseline = "middle";
  pen.lineJoin = "round";
  for (const [id, p] of all) {
    const [place, seat] = [ring.places.get(id)!, s.seats.get(id)!];
    if (place.up === null) continue;
    const px = seat.d === 1 ? letters * 1.35 : seat.d === 2 ? letters * 1.12 : letters;
    pen.font = `${seat.d < 3 ? 500 : 400} ${px}px ${colors.font}`;
    const left = Math.cos(seat.a) < 0;
    const w = pen.measureText(place.name).width;
    const box = { x: left ? p.x - w - 9 : p.x + 9, y: p.y - px * 0.62, w, h: px * 1.24 };
    const at = cells(box);
    if (at.some((c) => taken.get(c)?.some((b) => box.x < b.x + b.w + 6 && b.x < box.x + box.w + 6 && box.y < b.y + b.h && b.y < box.y + box.h))) continue;
    for (const c of at) taken.set(c, [...(taken.get(c) ?? []), box]);
    pen.globalAlpha = lit.size && !lit.has(id) ? 0.45 : 1;
    pen.textAlign = left ? "right" : "left";
    pen.lineWidth = 4;
    pen.strokeStyle = colors.bg;
    const x = left ? p.x - 9 : p.x + 9;
    pen.strokeText(place.name, x, p.y);
    pen.fillStyle = place.state === "empty" ? colors.dim : place.state === "open" ? colors.you : seat.d === 1 ? colors.name(s.hues[id] ?? 200) : colors.ink;
    pen.fillText(place.name, x, p.y);
  }
  pen.globalAlpha = 1;
}
