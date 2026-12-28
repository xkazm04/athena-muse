// Where around the middle each branch of the map goes, as pure functions. A branch keeps its direction for life:
// a new one comes into the widest gap, beside what it is tied to most when there is a choice, and those that were
// there make room without changing their order. Directions are parts of a full turn, clockwise from straight up.

/** The direction of each branch by its id. */
export type Homes = Readonly<Record<string, number>>;

/** The first branch goes to the right, where the eye goes on from a name. */
const FIRST = 0.25;
/** A gap this much smaller than the widest is still taken when a tied branch stands at it. */
const NEARLY = 0.62;

const turn = (x: number): number => ((x % 1) + 1) % 1;
/** From `a` clockwise to `b`; a whole turn when they are the same. */
const way = (a: number, b: number): number => turn(b - a) || 1;
/** The shorter way between two directions, 0 to a half. */
export const apart = (a: number, b: number): number => Math.min(turn(a - b), turn(b - a));

/** A direction for every id: those in `kept` hold theirs, the others are given one in the order they came. */
export function homesOf(ids: readonly string[], ties: (a: string, b: string) => number, kept: Homes = {}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of ids) if (typeof kept[id] === "number") out[id] = turn(kept[id]!);
  for (const id of ids) {
    if (id in out) continue;
    const there = Object.entries(out).sort((a, b) => a[1] - b[1]);
    if (!there.length) {
      out[id] = FIRST;
      continue;
    }
    const gaps = there.map(([a, at], i) => {
      const [b, to] = there[(i + 1) % there.length]!;
      const wide = way(at, to);
      return { at: turn(at + wide / 2), wide, tied: ties(id, a) + (a === b ? 0 : ties(id, b)) };
    });
    const widest = Math.max(...gaps.map((g) => g.wide));
    const best = gaps.filter((g) => g.wide >= widest * NEARLY).reduce((a, b) => (b.tied > a.tied || (b.tied === a.tied && b.wide > a.wide + 1e-9) ? b : a));
    out[id] = best.at;
  }
  return out;
}

/** `ids` clockwise, by their directions. */
export const around = (ids: readonly string[], homes: Homes): string[] => [...ids].sort((a, b) => (homes[a] ?? 0) - (homes[b] ?? 0));

/** Puts what goes around (`homes`, clockwise) on places that go around (`places`, clockwise) without changing the
 *  order: how many places on the first one goes, so that all of them together move least. */
export function turned(homes: readonly number[], places: readonly number[]): number {
  let best = 0;
  let least = Infinity;
  for (let by = 0; by < places.length; by++) {
    let sum = 0;
    homes.forEach((h, i) => (sum += apart(h, places[(i + by) % places.length]!) ** 2));
    if (sum < least - 1e-9) {
      least = sum;
      best = by;
    }
  }
  return best;
}

/** How much of the ring the roots of all strands take together at the most, and one of them where they have room. */
const ROUND = 0.92;
const ROOT = 0.0068;
/** Between the roots of two branches, in roots. */
export const APART = 1.6;
/** The part of the ring one strand's root takes, by how many strands each branch has. */
export const rootOf = (strands: readonly number[]): number => ROOT * Math.min(1, ROUND / (ROOT * strands.reduce((n, k) => n + Math.max(1, k) + APART, 0)));

/** Seats around a ring: each as wide as `size` says and as near as it can to where it looks (`to`), in the order
 *  given, none over another. Answers their middles. Sizes are parts of the turn and together less than one. */
export function seats(to: readonly number[], size: readonly number[]): number[] {
  const n = to.length;
  if (n < 2) return to.map(turn);
  // unrolled, so that each stands after the one before it
  const at = [to[0]!];
  for (let i = 1; i < n; i++) {
    let step = turn(to[i]! - turn(at[i - 1]!));
    // what looks a little back stands a little back, not once around
    if (step > 0.75) step -= 1;
    at.push(at[i - 1]! + step);
  }
  const least = (i: number) => (size[i]! + size[(i + 1) % n]!) / 2;
  for (let round = 0; round < 80; round++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      const next = last ? at[0]! + 1 : at[i + 1]!;
      const over = least(i) - (next - at[i]!);
      if (over <= 1e-6) continue;
      at[i] = at[i]! - over / 2;
      if (last) at[0] = at[0]! + over / 2;
      else at[i + 1] = at[i + 1]! + over / 2;
      moved = Math.max(moved, over);
    }
    if (moved < 1e-4) break;
  }
  return at.map(turn);
}
