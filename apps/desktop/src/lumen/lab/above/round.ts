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
/** How many ends' room one that was given more takes. */
const WIDE = 3;

/** The radius of a step in a ring as deep as this; a shallow design reaches the rim too. */
export const outAt = (d: number, deep: number): number => {
  const [low, high] = [RADII[Math.min(LAST, Math.floor(d))]!, RADII[Math.min(LAST, Math.ceil(d))]!];
  return (low + (high - low) * (d - Math.floor(d))) / RADII[Math.max(1, Math.min(LAST, deep))]!;
};

/** `wide`: ends that are looked at now get more room than the others, so that their marks stand apart. */
export function ringOf(design: AboveDesign, wide?: ReadonlySet<string>): Ring {
  const places = new Map(design.places.map((p) => [p.id, p]));
  const kids = new Map<string, string[]>();
  for (const p of design.places) {
    if (p.up === null) continue;
    const row = kids.get(p.up);
    if (row) row.push(p.id);
    else kids.set(p.up, [p.id]);
  }
  const middle = design.places[0]!.id;
  const areaOf = new Map<string, string>();
  const room = (id: string) => (wide?.has(id) ? WIDE : 1);
  const ends = (id: string): number => (kids.get(id) ?? []).reduce((n, k) => n + ends(k), 0) || room(id);
  const all = Math.max(ENDS, ends(middle));
  const seats = new Map<string, Seat>();
  const angle = (n: number) => (n / all) * Math.PI * 2 + TOP;
  let next = 0;
  let deep = 1;
  const go = (id: string, d: number, area: string | null): Seat => {
    if (area) areaOf.set(id, area);
    deep = Math.max(deep, d);
    const under = (kids.get(id) ?? []).map((k) => go(k, d + 1, area ?? k));
    const at = angle(next + (room(id) - 1) / 2);
    if (!under.length) next += room(id);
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

/** Whose it is: a name that stands at more than one place says nothing alone. Null where it speaks for itself. */
export function whoseOf(ring: Ring, id: string): string | null {
  const place = ring.places.get(id);
  if (!place?.up || place.up === ring.middle) return null;
  let twins = TWINS.get(ring);
  if (!twins) {
    const seen = new Set<string>();
    twins = new Set();
    for (const p of ring.places.values()) {
      if (seen.has(p.name)) twins.add(p.name);
      seen.add(p.name);
    }
    TWINS.set(ring, twins);
  }
  return twins.has(place.name) ? ring.places.get(place.up)!.name : null;
}
const TWINS = new WeakMap<Ring, Set<string>>();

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

/** How far the tree reaches from its middle to each side, of its radius: few are as deep all the way round. */
export function reachOf(ring: Ring): Edges {
  const out = { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 };
  for (const seat of ring.seats.values()) {
    const r = outAt(seat.d, ring.deep);
    const [x, y] = [Math.cos(seat.a) * r, Math.sin(seat.a) * r];
    if (x > out.right) out.right = x;
    if (-x > out.left) out.left = -x;
    if (y > out.bottom) out.bottom = y;
    if (-y > out.top) out.top = -y;
  }
  return out;
}
/** Px beside the ring for the names round it, and over and under it. */
const ASIDE = 170;
const RIM = 30;
/** And between the words at a corner and the first name. */
const APART = 20;
/** As large as the room allows, in the middle of it, and away from the words at a corner as far as there is room on the other
 *  side. `words`: px they take at the left or the right. */
export function frameOf(size: { w: number; h: number }, insets: Edges, reach: Edges, words: { left: number; right: number }): Frame {
  const [w, h] = [size.w - insets.left - insets.right, size.h - insets.top - insets.bottom];
  const aside = Math.min(ASIDE, w * 0.24);
  const r = Math.max(40, Math.min((h - 2 * RIM) / (reach.top + reach.bottom), (w - 2 * aside) / (reach.left + reach.right)));
  const [low, high] = [insets.left + words.left + APART + aside + r * reach.left, size.w - insets.right - words.right - APART - aside - r * reach.right];
  // where both cannot be had it gives up the names' room at the free side, and no more
  const free = aside * 0.3;
  let cx = insets.left + w / 2 + ((reach.left - reach.right) * r) / 2;
  if (words.left) cx = Math.max(cx, Math.min(low, size.w - insets.right - free - r * reach.right));
  if (words.right) cx = Math.min(cx, Math.max(high, insets.left + free + r * reach.left));
  return { cx, cy: insets.top + (h + (reach.top - reach.bottom) * r) / 2, r };
}

/** The way of the eye from one view to another: far apart, it rises to see where it goes and comes down again, so the ground
 *  passes at one pace (van Wijk and Nuij). `long` is how much there is to see on the way. */
export function flight(from: Eye, to: Eye, wide: number): { at: (s: number) => Eye; long: number } {
  const RHO = 1.25;
  const [ax, ay, aw] = [-from.x / from.z, -from.y / from.z, wide / from.z];
  const [bx, by, bw] = [-to.x / to.z, -to.y / to.z, wide / to.z];
  const [dx, dy] = [bx - ax, by - ay];
  const far = Math.hypot(dx, dy);
  const eye = (x: number, y: number, w: number): Eye => {
    const z = Math.max(1, wide / w);
    return { x: -x * z, y: -y * z, z };
  };
  if (far < wide * 1e-4) {
    const long = Math.abs(Math.log(bw / aw)) / RHO;
    return { long, at: (s) => (s >= 1 ? to : eye(ax + dx * s, ay + dy * s, aw * (bw / aw) ** s)) };
  }
  const p2 = RHO * RHO;
  const b0 = (bw * bw - aw * aw + p2 * p2 * far * far) / (2 * aw * p2 * far);
  const b1 = (bw * bw - aw * aw - p2 * p2 * far * far) / (2 * bw * p2 * far);
  const [r0, r1] = [-Math.asinh(b0), -Math.asinh(b1)];
  const long = (r1 - r0) / RHO;
  return {
    long,
    at: (s) => {
      if (s >= 1) return to;
      const v = r0 + RHO * long * s;
      const u = (aw / (p2 * far)) * (Math.cosh(r0) * Math.tanh(v) - Math.sinh(r0));
      return eye(ax + dx * u, ay + dy * u, (aw * Math.cosh(r0)) / Math.cosh(v));
    },
  };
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
 *  them outside of the whole circle, for a line leads to each; one may have a mind of its own. What would lie on another gives way up or down. */
export function around(at: readonly { id: string; a: number; w: number; rim?: boolean; from?: Point }[], dots: readonly Point[], f: Frame, room: Edges, line: number, rim: boolean): Named[] {
  const out: Named[] = [];
  const covers = (x: number, y: number, w: number, left: boolean) => {
    const from = left ? x - w - 6 : x - 6;
    return dots.some((p) => p.x > from && p.x < from + w + 12 && Math.abs(p.y - y) < line * 0.62);
  };
  const held = (y: number) => Math.min(room.bottom - line / 2, Math.max(room.top + line / 2, y));
  for (const left of [false, true]) {
    const side = at.filter((n) => Math.cos(n.a) < 0 === left).map((n) => {
      const [cos, sin] = [Math.cos(n.a), Math.sin(n.a)];
      const out = n.rim ?? rim;
      let r = out ? f.r * 1.05 + 4 : f.r * 0.62;
      const spot = () => ({ x: f.cx + cos * (r + 10), y: held(f.cy + sin * (r + 10)) });
      while (!out && r < f.r * 1.08 && covers(spot().x, spot().y, n.w, left)) r += 5;
      return { ...n, ...spot() };
    }).sort((a, b) => a.y - b.y);
    side.length = Math.min(side.length, Math.max(1, Math.floor((room.bottom - room.top) / line)));
    let y = room.top + line / 2;
    for (const n of side) y = (n.y = Math.max(y, n.y)) + line;
    y = room.bottom - line / 2;
    for (const n of [...side].reverse()) y = (n.y = Math.min(y, n.y)) - line;
    // a line that would run through a name over or under its own: the two change places
    const through = (lead: (typeof side)[number], y: number, oy: number): number | null => {
      if (!lead.from) return null;
      const x = f.cx + (left ? -1 : 1) * (Math.sqrt(Math.max(0, (f.r * 1.05) ** 2 - (y - f.cy) ** 2)) + 8);
      const s = (oy - lead.from.y) / (y - lead.from.y || 1);
      return s > 0 && s < 1 ? lead.from.x + (x - lead.from.x) * s : null;
    };
    const crossed = (lead: (typeof side)[number], y: number, other: (typeof side)[number], oy: number): boolean => {
      const at = other.from ? null : through(lead, y, oy);
      return at !== null && (left ? at < other.x + 6 && at > other.x - other.w - 6 : at > other.x - 6 && at < other.x + other.w + 6);
    };
    for (let i = 1; i < side.length; i++) {
      const [a, b] = [side[i - 1]!, side[i]!];
      if (!(crossed(a, a.y, b, b.y) || crossed(b, b.y, a, a.y)) || crossed(a, b.y, b, a.y) || crossed(b, a.y, a, b.y)) continue;
      [a.y, b.y] = [b.y, a.y];
      [side[i - 1], side[i]] = [b, a];
    }
    for (const n of side) {
      // moved up or down it goes out again until nothing lies under it, and never past the window
      const way = left ? -1 : 1;
      let x = n.x;
      if (n.rim ?? rim) x = f.cx + way * Math.max(Math.abs(n.x - f.cx), Math.sqrt(Math.max(0, (f.r * 1.05) ** 2 - (n.y - f.cy) ** 2)) + 8);
      else while (Math.abs(x - f.cx) < f.r * 1.15 && covers(x, n.y, n.w, left)) x += way * 5;
      // and where another's line still runs through it, it stands beside that line
      const by = side.flatMap((l) => (crossed(l, l.y, { ...n, x }, n.y) ? [through(l, l.y, n.y)!] : []));
      if (by.length) x = left ? Math.min(...by) - 12 : Math.max(...by) + 12;
      out.push({ id: n.id, left, y: n.y, x: Math.min(room.right - Math.min(n.w, 90), Math.max(room.left + Math.min(n.w, 90), x)) });
    }
  }
  return out;
}
