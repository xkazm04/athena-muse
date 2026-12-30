// Light along the branches: from one place it runs over the tree's own lines to every place it touches, up to where their ways
// part and out again. What many ways share is one strong stream. Pure.

import { outAt, wayOf, type Ring } from "../../round";

export interface Beam {
  /** The line between this place and what it hangs on. */
  id: string;
  /** It runs from the place towards the middle. */
  inward: boolean;
  /** How far the light has come when it begins here, and how long the line is, in radii of the tree. */
  at: number;
  long: number;
  /** How many of the touched places lie behind it. */
  load: number;
  /** One of them cannot stay as it is. */
  bad: boolean;
}
export interface Light {
  beams: readonly Beam[];
  /** When the light reaches each place that is touched. */
  reach: ReadonlyMap<string, number>;
  /** When it has reached all. */
  end: number;
}

export function lightOf(ring: Ring, from: string, to: readonly string[], bad: ReadonlySet<string> = new Set()): Light {
  const beams = new Map<string, Beam>();
  const reach = new Map<string, number>();
  if (!ring.seats.has(from)) return { beams: [], reach, end: 0 };
  const long = (id: string) => {
    const [s, u] = [ring.seats.get(id)!, ring.seats.get(ring.places.get(id)!.up!)!];
    const [r, q] = [outAt(s.d, ring.deep), outAt(u.d, ring.deep)];
    return Math.hypot(r * Math.cos(s.a) - q * Math.cos(u.a), r * Math.sin(s.a) - q * Math.sin(u.a));
  };
  const start = wayOf(ring, from);
  const nth = new Map(start.map((id, i) => [id, i]));
  let end = 0;
  for (const id of to) {
    if (!ring.seats.has(id)) continue;
    const way = wayOf(ring, id);
    const meet = way.findIndex((x) => nth.has(x));
    let at = 0;
    const step = (x: string, inward: boolean) => {
      const l = long(x);
      const had = beams.get(x);
      beams.set(x, { id: x, inward, at, long: l, load: (had?.load ?? 0) + 1, bad: (had?.bad ?? false) || bad.has(id) });
      at += l;
    };
    for (const x of start.slice(0, nth.get(way[meet]!)!)) step(x, true);
    for (const x of way.slice(0, meet).reverse()) step(x, false);
    reach.set(id, at);
    end = Math.max(end, at);
  }
  return { beams: [...beams.values()], reach, end };
}
