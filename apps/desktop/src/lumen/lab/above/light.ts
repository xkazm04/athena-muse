// The light of something new on the round tree: it begins where the new thing grows, runs along the branches to the middle
// they share and out again to every place it touches. A branch many are reached through is a wide one. Pure.

import type { Impact, ImpactHit, ImpactHow, Lane } from "./design";
import { outAt, wayOf, type Eye, type Frame, type Point, type Ring } from "./round";

/** The order one goes through them: what cannot stand first, then what the person has to look at. */
export const KINDS: readonly ImpactHow[] = ["clash", "again", "changes", "helps"];
export const LANES: readonly Lane[] = [...KINDS, "new"];
/** What a touched place is drawn as; `out` is one the person leaves out. */
export type Mark = Lane | "out";

/** A lit branch, named by its outer end. */
export interface Beam {
  /** How many touched places are reached through it, and how many of them are clashes. */
  n: number;
  bad: number;
  /** Steps of light from where it begins to the far end of this branch. */
  far: number;
}
export interface Light {
  /** Where the light begins: the first new place, or the first touched one where nothing is new. */
  origin: string | null;
  hits: ReadonlyMap<string, ImpactHit>;
  fresh: ReadonlySet<string>;
  beams: ReadonlyMap<string, Beam>;
  /** Steps of light to each touched place. */
  far: ReadonlyMap<string, number>;
  marks: ReadonlyMap<string, Mark>;
  /** The furthest it goes. */
  reach: number;
  /** Every lane in the order of the circle, so that the next one is the nearest. */
  lanes: Readonly<Record<Lane, readonly string[]>>;
}

export function lightOf(ring: Ring, impact: Impact, without: ReadonlySet<string> = new Set()): Light {
  const hits = new Map(impact.hits.filter((h) => ring.seats.has(h.id)).map((h) => [h.id, h]));
  const fresh = new Set(impact.added.filter((p) => ring.seats.has(p.id)).map((p) => p.id));
  const origin = [...fresh][0] ?? [...hits.keys()][0] ?? null;
  const from = origin ? wayOf(ring, origin) : [];
  const step = new Map(from.map((id, i) => [id, i]));
  const beams = new Map<string, Beam>();
  const far = new Map<string, number>();
  const marks = new Map<string, Mark>();
  let reach = 0;
  const lit = (id: string, at: number, bad: boolean) => {
    const had = beams.get(id);
    beams.set(id, { n: (had?.n ?? 0) + 1, bad: (had?.bad ?? 0) + (bad ? 1 : 0), far: Math.min(had?.far ?? Infinity, at) });
  };
  for (const id of fresh) {
    marks.set(id, without.has(id) ? "out" : "new");
    far.set(id, 0);
  }
  for (const hit of hits.values()) {
    const out = without.has(hit.id);
    marks.set(hit.id, out ? "out" : hit.how);
    const to = wayOf(ring, hit.id);
    // the first place both ways to the middle share: there the light turns outwards
    const turn = to.findIndex((id) => step.has(id));
    const inwards = turn < 0 ? 0 : step.get(to[turn]!)!;
    far.set(hit.id, inwards + Math.max(0, turn));
    if (out || turn < 0) continue;
    reach = Math.max(reach, inwards + turn);
    const bad = hit.how === "clash";
    for (let i = 0; i < inwards; i++) lit(from[i]!, i + 1, bad);
    for (let j = 0; j < turn; j++) lit(to[j]!, inwards + turn - j, bad);
  }
  const round = (ids: Iterable<string>) => [...ids].sort((a, b) => ring.seats.get(a)!.a - ring.seats.get(b)!.a);
  const lanes = Object.fromEntries(LANES.map((l) => [l, l === "new" ? round(fresh) : round([...hits.values()].filter((h) => h.how === l).map((h) => h.id))])) as Record<Lane, string[]>;
  return { origin, hits, fresh, beams, far, marks, reach, lanes };
}

/** The lane a place is gone through in, or null where the new thing does not touch it. */
export const laneOf = (light: Light, id: string): Lane | null => light.hits.get(id)?.how ?? (light.fresh.has(id) ? "new" : null);

/** The next of its lane, `by` 1 or -1; null past its end. With none, the first of the first lane that has any. */
export function stepFrom(light: Light, on: string | null, by: 1 | -1): string | null {
  if (!on) return LANES.map((l) => light.lanes[l][0]).find((id) => id !== undefined) ?? null;
  const lane = laneOf(light, on);
  const row = lane ? light.lanes[lane] : [];
  return row[row.indexOf(on) + by] ?? null;
}

/** Near enough that neighbours at the rim can be told apart, and never so near that one is lost. */
export function zoomFor(ring: Ring, f: Frame): number {
  let ends = 0;
  for (const id of ring.seats.keys()) if (!ring.kids.get(id)?.length) ends += 1;
  return Math.min(4.6, Math.max(2.1, (ends * 7.5) / (Math.PI * 2 * Math.max(1, f.r))));
}
/** How near one goes to read one place: what it hangs on and what hangs on it stay in the window, so a place close to the
 *  middle is seen from further away than an end at the rim. */
export function zoomAt(ring: Ring, id: string, f: Frame): number {
  const d = ring.seats.get(id)?.d ?? 1;
  const span = (outAt(Math.min(ring.deep, d + 1), ring.deep) - outAt(Math.max(0, d - 1), ring.deep)) * Math.max(1, f.r);
  return Math.max(1.8, Math.min(zoomFor(ring, f), 330 / span));
}
/** The eye from which a place stands at this point of the window, `z` near. */
export function eyeAt(ring: Ring, id: string, f: Frame, at: Point, z: number): Eye | null {
  const seat = ring.seats.get(id);
  if (!seat) return null;
  const r = outAt(seat.d, ring.deep) * f.r * z;
  return { z, x: at.x - f.cx - Math.cos(seat.a) * r, y: at.y - f.cy - Math.sin(seat.a) * r };
}

/** Px a note beside the place one reads takes at most, and how far from the place it begins. */
export const NOTE = { w: 430, h: 210, gap: 34 };
interface Room {
  size: { w: number; h: number };
  insets: { top: number; bottom: number; left: number; right: number };
}
/** Where a place is brought to be read: a little beside the middle, with room for its note on its outer side, and the note
 *  clear of the words at a corner (`words`, px at the left or the right). */
export function standFor(outwards: "left" | "right", { size, insets }: Room, words: { left: number; right: number }): Point {
  const [w, h] = [size.w - insets.left - insets.right, size.h - insets.top - insets.bottom];
  const aside = Math.min(200, w * 0.15);
  const [low, high] = [insets.left + 60, size.w - insets.right - 60];
  const takes = NOTE.w + NOTE.gap + 14;
  const x = outwards === "left" ? Math.max(insets.left + w / 2 + aside, insets.left + words.left + takes) : Math.min(insets.left + w / 2 - aside, size.w - insets.right - words.right - takes);
  return { x: Math.min(high, Math.max(low, x)), y: insets.top + h / 2 };
}
/** Where a note of this size stands beside a place at `p`, and always in the window. */
export function noteAt(p: Point, outwards: "left" | "right", own: { w: number; h: number }, { size, insets }: Room): Point {
  const held = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
  return {
    x: held(outwards === "left" ? p.x - NOTE.gap - own.w : p.x + NOTE.gap, insets.left + 10, size.w - insets.right - own.w - 10),
    y: held(p.y - own.h / 2, insets.top + 10, size.h - insets.bottom - own.h - 10),
  };
}

/** The person's own words as a head: their first sentence, while it is short. */
export function headOf(impact: Pick<Impact, "said" | "added">, most = 64): string {
  const first = /^.*?[.!?](?=\s|$)/.exec(impact.said)?.[0] ?? impact.said;
  return first.length <= most ? first : impact.said.length <= most ? impact.said : (impact.added[0]?.name ?? `${impact.said.slice(0, most - 1).trimEnd()}…`);
}
