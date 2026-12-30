// The design as a round tree: the middle, its areas around it, and every place further out the deeper it lies. The ends
// share the circle evenly, in the order of the design, so an area is as wide as it has ends, and stands where it stood.
// Pure: what is here knows neither a window nor a colour.

import type { AboveDesign, AbovePlace } from "./design";

export interface Seat {
  /** The angle in radians, clockwise from the top of the circle: the screen's own, `Math.cos` right and `Math.sin` down. */
  a: number;
  /** Steps from the middle. */
  d: number;
  /** The ends under it lie between these two angles. */
  from: number;
  to: number;
}
export interface Ring {
  seats: ReadonlyMap<string, Seat>;
  places: ReadonlyMap<string, AbovePlace>;
  kids: ReadonlyMap<string, readonly string[]>;
  /** The area each place is in; the middle is in none. */
  areaOf: ReadonlyMap<string, string>;
  areas: readonly string[];
  middle: string;
  /** The deepest step there is, at most the outermost circle. */
  deep: number;
}
export interface Point {
  x: number;
  y: number;
}

/** How far out each step lies, of the whole radius: wide steps first, where few places have much to say, narrow ones at the rim. */
export const RADII = [0, 0.3, 0.5, 0.67, 0.8, 0.9, 0.97, 1] as const;
const LAST = RADII.length - 1;
const TOP = -Math.PI / 2;
/** A design of few ends does not stretch over the whole circle: its first branches lie side by side. */
const ENDS = 12;

/** The radius of a step in a ring as deep as this; a shallow design reaches the rim too. */
export const outAt = (d: number, deep: number): number => {
  const [low, high] = [RADII[Math.min(LAST, Math.floor(d))]!, RADII[Math.min(LAST, Math.ceil(d))]!];
  return (low + (high - low) * (d - Math.floor(d))) / RADII[Math.max(1, Math.min(LAST, deep))]!;
};

export function ringOf(design: AboveDesign): Ring {
  const places = new Map(design.places.map((p) => [p.id, p]));
  const kids = new Map<string, string[]>();
  for (const p of design.places) if (p.up !== null) kids.set(p.up, [...(kids.get(p.up) ?? []), p.id]);
  const middle = design.places[0]!.id;
  const areaOf = new Map<string, string>();
  const ends = (id: string): number => (kids.get(id) ?? []).reduce((n, k) => n + ends(k), 0) || 1;
  const all = Math.max(ENDS, ends(middle));
  const seats = new Map<string, Seat>();
  const angle = (n: number) => (n / all) * Math.PI * 2 + TOP;
  let next = 0;
  let deep = 1;
  const go = (id: string, d: number, area: string | null): Seat => {
    if (area) areaOf.set(id, area);
    deep = Math.max(deep, d);
    const under = (kids.get(id) ?? []).map((k) => go(k, d + 1, area ?? k));
    const at = angle(next);
    if (!under.length) next += 1;
    const [first, last] = [under[0], under[under.length - 1]];
    const seat: Seat = first && last ? { a: (first.a + last.a) / 2, d, from: first.from, to: last.to } : { a: at, d, from: at, to: at };
    seats.set(id, seat);
    return seat;
  };
  go(middle, 0, null);
  return { seats, places, kids, areaOf, areas: kids.get(middle) ?? [], middle, deep: Math.min(LAST, deep) };
}

/** Between two rings, `s` from 0 to 1: what is new grows out of what it hangs on, what stayed goes to its new place. */
export function between(was: Ring | null, now: Ring, s: number): ReadonlyMap<string, Seat> {
  if (!was || s >= 1) return now.seats;
  const out = new Map<string, Seat>();
  for (const [id, to] of now.seats) {
    let up: string | null | undefined = id;
    while (up && !was.seats.has(up)) up = now.places.get(up)?.up;
    const from = (up && was.seats.get(up)) || to;
    const mix = (a: number, b: number) => a + (b - a) * s;
    out.set(id, { a: mix(from.a, to.a), d: mix(from.d, to.d), from: mix(from.from, to.from), to: mix(from.to, to.to) });
  }
  return out;
}

/** From it to the middle, itself first. */
export function wayOf(ring: Ring, id: string): string[] {
  const out: string[] = [];
  for (let at: string | null | undefined = id; at; at = ring.places.get(at)?.up) out.push(at);
  return out;
}
/** It and all that hangs on it. */
export const underOf = (ring: Ring, id: string): string[] => [id, ...(ring.kids.get(id) ?? []).flatMap((k) => underOf(ring, k))];

/** What the ring is seen through: `z` 1 is all of it, `x` and `y` how far it was pushed, in px of the window. */
export interface Eye {
  x: number;
  y: number;
  z: number;
}
export const ALL: Eye = { x: 0, y: 0, z: 1 };
export const NEAREST = 16;
/** Where the ring stands in its window: its middle and its radius while all of it is seen. */
export interface Frame {
  cx: number;
  cy: number;
  r: number;
}
export const spotAt = (seat: Pick<Seat, "a" | "d">, deep: number, f: Frame, eye: Eye): Point => {
  const r = outAt(seat.d, deep) * f.r * eye.z;
  return { x: f.cx + eye.x + Math.cos(seat.a) * r, y: f.cy + eye.y + Math.sin(seat.a) * r };
};
/** Nearer or further, with the place under the pointer staying there. All of it stands in the middle again. */
export function nearer(eye: Eye, f: Frame, at: Point, by: number): Eye {
  const z = Math.min(NEAREST, Math.max(1, eye.z * by));
  if (z === 1) return ALL;
  const k = z / eye.z;
  return held({ z, x: at.x - f.cx - (at.x - f.cx - eye.x) * k, y: at.y - f.cy - (at.y - f.cy - eye.y) * k }, f);
}
/** Pushed no further than its rim: some of it is always in sight. */
export function held(eye: Eye, f: Frame): Eye {
  const most = f.r * eye.z;
  const keep = (n: number) => Math.min(most, Math.max(-most, n));
  return eye.z === 1 ? ALL : { z: eye.z, x: keep(eye.x), y: keep(eye.y) };
}
/** The eye from which these fill the window, `room` px of it around the middle. */
export function eyeOn(ring: Ring, ids: readonly string[], f: Frame, room: { w: number; h: number }, most = 6): Eye {
  const at = ids.flatMap((id) => ring.seats.get(id) ?? []).map((s) => spotAt(s, ring.deep, { ...f, cx: 0, cy: 0 }, ALL));
  if (!at.length) return ALL;
  const [l, r] = [Math.min(...at.map((p) => p.x)), Math.max(...at.map((p) => p.x))];
  const [t, b] = [Math.min(...at.map((p) => p.y)), Math.max(...at.map((p) => p.y))];
  const z = Math.min(most, Math.max(1, Math.min(room.w / Math.max(1, r - l), room.h / Math.max(1, b - t))));
  return z <= 1.05 ? ALL : { z, x: (-(l + r) / 2) * z, y: (-(t + b) / 2) * z };
}

export interface Named {
  id: string;
  x: number;
  y: number;
  /** It ends there and reads towards the left. */
  left: boolean;
}
export interface Edges {
  top: number;
  bottom: number;
  left: number;
  right: number;
}
/** Names round the ring, each beside the angle of its place and as near to it as no dot lies under its letters; `rim`: all of
 *  them outside of the whole circle, for a line leads to each. What would lie on another gives way up or down. */
export function around(at: readonly { id: string; a: number; w: number }[], dots: readonly Point[], f: Frame, room: Edges, line: number, rim: boolean): Named[] {
  const out: Named[] = [];
  const covers = (x: number, y: number, w: number, left: boolean) => {
    const from = left ? x - w - 6 : x - 6;
    return dots.some((p) => p.x > from && p.x < from + w + 12 && Math.abs(p.y - y) < line * 0.62);
  };
  const held = (y: number) => Math.min(room.bottom - line / 2, Math.max(room.top + line / 2, y));
  for (const left of [false, true]) {
    const side = at.filter((n) => Math.cos(n.a) < 0 === left).map((n) => {
      const [cos, sin] = [Math.cos(n.a), Math.sin(n.a)];
      let r = rim ? f.r * 1.05 + 4 : f.r * 0.62;
      const spot = () => ({ x: f.cx + cos * (r + 10), y: held(f.cy + sin * (r + 10)) });
      while (!rim && r < f.r * 1.08 && covers(spot().x, spot().y, n.w, left)) r += 5;
      return { ...n, ...spot() };
    }).sort((a, b) => a.y - b.y);
    side.length = Math.min(side.length, Math.max(1, Math.floor((room.bottom - room.top) / line)));
    let y = room.top + line / 2;
    for (const n of side) y = (n.y = Math.max(y, n.y)) + line;
    y = room.bottom - line / 2;
    for (const n of [...side].reverse()) y = (n.y = Math.min(y, n.y)) - line;
    for (const n of side) {
      // moved up or down it goes out again until nothing lies under it, and never past the window
      const way = left ? -1 : 1;
      let x = n.x;
      if (rim) x = f.cx + way * Math.max(Math.abs(n.x - f.cx), Math.sqrt(Math.max(0, (f.r * 1.05) ** 2 - (n.y - f.cy) ** 2)) + 8);
      else while (Math.abs(x - f.cx) < f.r * 1.15 && covers(x, n.y, n.w, left)) x += way * 5;
      out.push({ id: n.id, left, y: n.y, x: Math.min(room.right - Math.min(n.w, 90), Math.max(room.left + Math.min(n.w, 90), x)) });
    }
  }
  return out;
}
