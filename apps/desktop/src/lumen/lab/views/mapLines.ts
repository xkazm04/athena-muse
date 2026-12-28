// The lines of the map, as numbers: one strand for every decision, from the ring in the middle through the hub of its
// branch, past what it hangs on, to its name. So a branch is as thick as there is much in it, and so is the line to a
// decision much hangs on. Inside the ring one thread for every tie that no hanging shows, from the root of a strand
// to the root of the one it rests on: where they are dense, branches lean on each other. Pure: mapPaint.ts draws them.

import { pitch, type Box, type Lens, type LimbPlace, type P, type Place, type Plan, type TwigPlace } from "./mapPlan";
import { APART, rootOf, seats } from "./mapRing";
import type { Scene } from "./mapScene";

/** Bends one after the other: a point, then two handles and a point for each, x and y in turn. All ways are equally
 *  long, so that one can turn into another. */
export type Way = readonly number[];
/** How many bends a way has: two to the passage, through it to the hub, to what it hangs on, and on from there. */
export const BENDS = 7;
const LONG = 2 + 6 * BENDS;

export interface Strand {
  /** The twig it leads to, or the branch itself where nothing hangs yet. */
  id: string;
  limb: string;
  /** Where on the ring it begins, as part of a turn. */
  at: number;
  way: Way;
  /** Folded: it ends where the count is. */
  folded: boolean;
}

export interface Thread {
  from: string;
  to: string;
  /** A bend inside the ring, as points close enough to be joined, x and y in turn. */
  way: Way;
}

/** A point of the ring, `t` as part of a turn clockwise from the top; `k` of the way out from its middle. */
export function onRing(lens: Lens, t: number, k = 1): P {
  const a = t * 2 * Math.PI;
  return { x: lens.x + Math.sin(a) * lens.rx * k, y: lens.y - Math.cos(a) * lens.ry * k };
}
/** Which part of a turn a point lies at, seen from the middle of the ring. */
export function seen(lens: Lens, p: P): number {
  const a = Math.atan2((p.x - lens.x) / lens.rx, -(p.y - lens.y) / lens.ry) / (2 * Math.PI);
  return (a + 1) % 1;
}

const toward = (a: P, b: P, k: number): P => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

interface Leaf {
  id: string;
  end: P;
  folded: boolean;
  way: TwigPlace["way"];
  /** The ends of what it hangs on, the nearest to the hub first. */
  past: P[];
  /** Which one it is of its half, counted from the hub, and how many there are. */
  nth: number;
  of: number;
}

/** What a branch's strands lead to, clockwise along the ring, so that none crosses another in the branch. */
function leaves(limb: LimbPlace): Leaf[] {
  const byId = new Map(limb.twigs.map((t) => [t.id, t]));
  const past = (t: TwigPlace): P[] => {
    const up = t.up ? byId.get(t.up) : undefined;
    return up ? [...past(up), up.end] : [];
  };
  const half = (way: TwigPlace["way"]): Leaf[] => {
    const own: Omit<Leaf, "nth" | "of">[] = limb.twigs.filter((t) => t.way === way).map((t) => ({ id: t.id, end: t.end, folded: false, way, past: past(t) }));
    const last = limb.kind === "both" ? "down" : limb.kind;
    // folded by the person, they end where the branch does
    if (way === last) own.push(...limb.hidden.map((id) => ({ id, end: limb.more?.end ?? limb.hub, folded: true, way, past: [] })));
    return own.map((l, nth) => ({ ...l, nth, of: own.length }));
  };
  // clockwise is down on the right and up on the left; what is nearest to the hub bends off first
  const down = [...half("up").reverse(), ...half("side"), ...half("down")];
  return limb.dir === 1 ? down : down.reverse();
}

export function strandsOf(plan: Plan): Strand[] {
  const { lens } = plan;
  if (!plan.limbs.length) return [];
  const share = rootOf(plan.limbs.map((l) => l.twigs.length + l.hidden.length));
  /** Where a branch is reached from the ring: beside its passage, or right under its hub. */
  const door = (l: LimbPlace, roots: number): number => {
    if (l.lane !== null) return seen(lens, { x: lens.x + l.dir * lens.rx * 1.1, y: l.lane });
    if (l.kind === "side") return seen(lens, l.hub);
    const x = l.hub.x - l.dir * (4 + roots * share * lens.rx * 2.2);
    const t = Math.asin(Math.max(-0.97, Math.min(0.97, (x - lens.x) / lens.rx))) / (2 * Math.PI);
    return l.kind === "up" ? (t + 1) % 1 : 0.5 - t;
  };
  // the branches stand clockwise already, and so do their roots
  const limbs = plan.limbs.map((l) => {
    const own = leaves(l);
    return { l, own, to: door(l, own.length) };
  });
  const size = limbs.map(({ own }) => (Math.max(own.length, 1) + APART) * share);
  const middle = seats(limbs.map((x) => x.to), size);
  const words = wordsOf(plan);
  return limbs.flatMap(({ l, own }, i) => {
    const n = own.length;
    const wide = ((n - 1) / 2) * share;
    // roots under its own words would run over them: they go under the name first
    const crossed = l.lane === null && l.kind !== "side" && [-wide, wide].some((d) => (onRing(lens, middle[i]! + d).x - l.hub.x) * l.dir > 6);
    const slim = 5 + ((Math.max(1, n) - 1) * pitch(n)) / 2;
    const lane = crossed ? (l.kind === "up" ? l.cell.y + l.cell.h + slim : l.cell.y - slim) : l.lane;
    const go = (k: number, close: number, leaf: Leaf | null): Way => {
      const off = k - (n - 1) / 2;
      return wayTo(lens, l, lane, middle[i]! + (n > 1 ? off * share : 0), n > 1 ? off * pitch(n) : 0, leaf, close);
    };
    // as wide a curve as the words beside it leave room for
    const over = (close: number) => (n > 2 ? [0, n >> 1, n - 1] : [0, n - 1]).reduce((sum, k) => sum + (own[k] ? met(go(k, close, own[k]!), words) : 0), 0);
    let close = 0;
    if (l.lane !== null && n) {
      let least = Infinity;
      for (const c of CLOSE) {
        const m = over(c);
        if (m < least) [least, close] = [m, c];
        if (!m) break;
      }
    }
    const one = (id: string, k: number, leaf: Leaf | null): Strand => {
      const at = middle[i]! + (n > 1 ? (k - (n - 1) / 2) * share : 0);
      return { id, limb: l.id, at: ((at % 1) + 1) % 1, folded: leaf?.folded ?? false, way: go(k, close, leaf) };
    };
    return n ? own.map((o, k) => one(o.id, k, o)) : [one(l.id, 0, null)];
  });
}

/** How close to the ring a branch may go on its way out, the widest curve first. */
const CLOSE = [0, 0.3, 0.55, 0.8, 1] as const;

/** Every word of the map as a box, a little larger than its letters. */
function wordsOf(plan: Plan): Box[] {
  const out: Box[] = [];
  const see = (p: Place | null) => p && p.wide > 1 && out.push({ x: (p.dir === 1 ? p.x : p.x - p.wide) - 3, y: p.y - 1, w: p.wide + 6, h: p.h + 1 });
  for (const l of plan.limbs) {
    see(l.name);
    see(l.text);
    see(l.more);
    l.twigs.forEach((t) => t.bud || see(t));
    l.groups.forEach(see);
  }
  return out;
}

/** How many points of a way lie on words, on its first bends: those from the ring to the hub. */
function met(w: Way, words: readonly Box[]): number {
  let n = 0;
  for (let i = 0; i < 12; i += 6)
    for (let k = 1; k <= 10; k++) {
      const t = k / 10;
      const u = 1 - t;
      const at = (j: number) => u * u * u * w[i + j]! + 3 * u * u * t * w[i + 2 + j]! + 3 * u * t * t * w[i + 4 + j]! + t * t * t * w[i + 6 + j]!;
      const [x, y] = [at(0), at(1)];
      for (const b of words)
        if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) {
          n += 1;
          break;
        }
    }
  return n;
}

/** From the ring at `at` to a leaf. `off`: px from the middle of its branch's strands, clockwise. `close`: 0 swings out
 *  in one curve, 1 goes along the ring first. */
function wayTo(lens: Lens, l: LimbPlace, lane: number | null, at: number, off: number, leaf: Leaf | null, close = 0): Way {
  const root = onRing(lens, at);
  const out: number[] = [root.x, root.y];
  const go = (a: P, b: P, to: P) => out.push(a.x, a.y, b.x, b.y, to.x, to.y);
  const end = (): P => ({ x: out[out.length - 2]!, y: out[out.length - 1]! });
  const nx = (root.x - lens.x) / lens.rx ** 2;
  const ny = (root.y - lens.y) / lens.ry ** 2;
  const len = Math.hypot(nx, ny) || 1;
  const out_ = (px: number): P => ({ x: root.x + (nx / len) * px, y: root.y + (ny / len) * px });
  const down = leaf?.way !== "up";
  /** Across the trunk: the one that bends off first runs beside the words. */
  const aside = leaf && leaf.way !== "side" ? l.dir * ((leaf.of - 1) / 2 - leaf.nth) * pitch(leaf.of) : 0;
  const hub: P = l.kind === "side" ? { x: l.hub.x, y: l.hub.y + l.dir * off } : { x: l.hub.x + aside, y: l.hub.y };
  if (lane !== null) {
    // out beside the ring, and round the corner into the branch
    const go_ = Math.sign(hub.x - root.x) || l.dir;
    const y = lane + go_ * off;
    const turn = l.kind === "both" ? 11 : 9;
    const corner = { x: hub.x, y };
    const gate = { x: hub.x - go_ * Math.min(turn + Math.abs(off), Math.abs(hub.x - root.x) * 0.5), y };
    const far = Math.abs(gate.x - root.x);
    const climbs = Math.abs(y - root.y);
    // no farther out than the passage itself
    const high = Math.max(4, climbs / Math.max(0.35, Math.abs(ny / len)));
    const over = Math.abs(lane - lens.y) > lens.ry;
    const wide = halved(root, out_(Math.min(far * 0.4, 46, l.lane === null || over ? high : 46)), { x: gate.x - go_ * far * 0.5, y }, gate);
    if (close && climbs > 14 && Math.sign(root.x - lens.x) === go_) {
      // past the branch beside the ring: up or down along the ring first, where no word stands
      const by = Math.sign(root.y - y);
      const x = root.x + go_ * (5 + Math.abs(off) * 0.25);
      const turned = { x, y: y + by * Math.min(climbs * 0.5, 22) };
      const tight = [{ x: x + go_ * 1.5, y: root.y - by * 2 }, { x, y: turned.y + by * Math.min(climbs * 0.45, 40) }, turned, { x, y: y + by * 2 }, { x: x + go_ * 12, y }, gate];
      wide.forEach((p, i) => (wide[i] = toward(p, tight[i]!, close)));
    }
    go(wide[0]!, wide[1]!, wide[2]!);
    go(wide[3]!, wide[4]!, wide[5]!);
    const on = l.kind === "both" ? { x: hub.x, y: y + (down ? 1 : -1) * (turn + 2) } : hub;
    go(toward(gate, corner, 0.6), toward(on, corner, 0.6), on);
  } else {
    const far = Math.hypot(hub.x - root.x, hub.y - root.y);
    const side = l.kind === "side";
    go(out_(Math.min(far * 0.42, 74)), side ? { x: hub.x - l.dir * Math.min(far * 0.45, 60), y: hub.y } : { x: hub.x, y: hub.y - (l.kind === "up" ? -1 : 1) * Math.min(far * 0.5, 34) }, hub);
    go(hub, hub, hub);
    // one that opens like a hand runs under its whole name first
    const past = side && leaf && leaf.end !== l.hub ? { x: l.name.x + l.dir * (l.name.wide + 5), y: hub.y } : hub;
    go(toward(hub, past, 0.33), toward(hub, past, 0.67), past);
  }
  if (!leaf || leaf.end === l.hub) return full(out);
  const from = end();
  /** Along the branch as far as a height, then off it. */
  const bend = (to: P) => {
    if (l.kind === "side") {
      const dx = (to.x - from.x) * 0.52;
      return go({ x: from.x + dx, y: from.y }, { x: to.x - dx, y: to.y }, to);
    }
    const corner = { x: from.x + l.dir * l.lean * Math.abs(to.y - from.y), y: to.y };
    go(toward(from, corner, 0.8), toward(to, corner, 0.86), to);
  };
  const [first, ...rest] = leaf.past;
  if (!first) {
    bend(leaf.end);
    return full(out);
  }
  // past what it hangs on: along the edge of those words, and off them to its own
  const slip = (p: P): P => ({ x: p.x + l.dir * 3.5 + Math.max(-1.6, Math.min(1.6, off * 0.24)), y: p.y });
  bend(slip(first));
  for (const to of [...rest, leaf.end]) {
    const a = end();
    const b = to === leaf.end ? to : slip(to);
    // straight past the text that stands between, and off it only at the end
    const late = Math.max(0.35, 1 - 14 / Math.max(1, Math.abs(b.y - a.y)));
    go({ x: a.x + l.dir * 0.6, y: a.y + (b.y - a.y) * late }, { x: a.x + l.dir * 0.6 + (b.x - a.x) * 0.15, y: b.y }, b);
  }
  return full(out);
}

/** One bend as two, with the same line: their handles and ends, without where it begins. */
function halved(a: P, b: P, c: P, d: P): P[] {
  const [ab, bc, cd] = [toward(a, b, 0.5), toward(b, c, 0.5), toward(c, d, 0.5)];
  const [abc, bcd] = [toward(ab, bc, 0.5), toward(bc, cd, 0.5)];
  return [ab, abc, toward(abc, bcd, 0.5), bcd, cd, d];
}

/** As many bends as every other way: the last ones stand still at its end. */
function full(way: number[]): Way {
  const [x, y] = [way[way.length - 2]!, way[way.length - 1]!];
  while (way.length < LONG) way.push(x, y);
  return way.slice(0, LONG);
}

/** How many of the bends lead from the ring to the hub; the others lead along the branch. */
export const TRUNK_BENDS = 3;

/** About how long a way is, or its first bends: close enough to let it grow and to run a light along it. */
export function lengthOf(w: Way, bends = BENDS): number {
  const d = (i: number, j: number) => Math.hypot(w[i]! - w[j]!, w[i + 1]! - w[j + 1]!);
  let sum = 0;
  for (let i = 0; i < bends * 6; i += 6) sum += (d(i, i + 6) + d(i, i + 2) + d(i + 2, i + 4) + d(i + 4, i + 6)) / 2;
  return sum;
}

/** How far inside the ring a thread runs that goes this part of a turn: short ones close to it, long ones deeper, and
 *  none over what stands in the middle. */
const deep = (turned: number): number => 1 - Math.min(0.2, 0.06 + turned * 0.38);

export function threadsOf(scene: Scene, strands: readonly Strand[], lens: Lens): Thread[] {
  const at = new Map(strands.map((s) => [s.id, s.at]));
  return scene.threads.flatMap(({ from, to }) => {
    const [a, b] = [at.get(from), at.get(to)];
    if (a === undefined || b === undefined) return [];
    return [{ from, to, way: bend(lens, a, b) }];
  });
}

/** Inside the ring from one of its points to another, the shorter way round. */
export function bend(lens: Lens, a: number, b: number): number[] {
  let by = b - a;
  if (by > 0.5) by -= 1;
  if (by < -0.5) by += 1;
  const k = deep(Math.abs(by));
  const n = Math.max(8, Math.ceil(Math.abs(by) * 56));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // away from the ring at once, along it, and back
    const inward = Math.sin(Math.PI * t) ** 0.55;
    const go = t * t * (3 - 2 * t);
    const { x, y } = onRing(lens, a + by * (0.35 * t + 0.65 * go), 1 - (1 - k) * inward);
    out.push(x, y);
  }
  return out;
}
