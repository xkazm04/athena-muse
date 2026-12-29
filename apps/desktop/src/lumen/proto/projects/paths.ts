// Where fifty roads run on one page (ADR NEXT-sp). A kind is one road of as many strands as it has projects: they leave
// its name together, each is bright as far as its project has come and dotted from there on, and they meet again at the
// end, where what is over has arrived. How far a project has come is the share of its steps that are done. Arithmetic
// only, in px of the field the roads are drawn on, counted from the side the page is read from; no letter is measured.

import { inLetters } from "../../theme/letters";
import type { Group, Item } from "./model";
import { nameWide } from "./sky";

/** What stands beside a head without being asked for: nothing, its name, or its name and its step under it. */
export type Speaks = 0 | 1 | 2;
export interface Strand {
  item: Item;
  /** Where the project is now. */
  x: number;
  y: number;
  says: Speaks;
  /** How wide what is said may be, and whether it stands before the head, where there is no room behind it. */
  wide: number;
  before: boolean;
}
export interface Way {
  group: Group;
  /** The height of its name, from where to where it reaches, and the strands of what is not over. */
  mid: number;
  from: number;
  to: number;
  strands: Strand[];
  /** What is over: it stands at the end. */
  ended: { item: Item; x: number; y: number }[];
}
export interface Ways {
  ways: Way[];
  /** Where the strands part, where they meet again, and between which places a project can stand. */
  parts: number;
  meets: number;
  begin: number;
  end: number;
}

/** The names of the kinds have this much of the width, and never less than so many letters. */
const NAMES = 0.15;
const NAMES_PX = 128;
/** The strands part and meet over so much of the width; what is over stands behind the end, so far from each other. */
const BEND = 0.055;
const ENDED_PX = 12;
/** Heads that are equally far stand so far from each other: together they are the front of the road. */
const FRONT_PX = 9;

/** Heights in px at standard letters, from the most that looks well to the least that can be read: between two strands
 *  nobody speaks on, for a name, for a name and its step, for a kind's own name, and between two kinds. */
const ROOMY = { quiet: 15, name: 34, step: 62, kind: 46, gap: 34 };
const TIGHT = { quiet: 3.6, name: 18.5, step: 40, kind: 23, gap: 3 };
type Sizes = typeof ROOMY;

/** 0 to 1 of the road; null when there is no road to be seen yet. */
export const farOf = (item: Pick<Item, "steps" | "done">): number | null => (item.steps.length ? Math.min(0.97, (item.done + 0.5) / item.steps.length) : null);

const isOver = (i: Item) => i.life === "over";
/** The furthest first, so that the heads of a kind are one front; what has no road comes last. */
const byFar = (a: Item, b: Item) => (farOf(b) ?? -1) - (farOf(a) ?? -1) || b.used - a.used || a.id.localeCompare(b.id);

const highOf = (says: Speaks, s: Sizes) => (says === 2 ? s.step : says === 1 ? s.name : s.quiet);

/** Who speaks, from the most to the least: everybody, those that move too, only what waits; and where even these names
 *  would lie on each other, the first of each kind that waits (`waysOf`). */
const PLANS: readonly ((item: Item) => Speaks)[] = [
  () => 2,
  (i) => (i.life === "waits" || i.life === "moves" ? 2 : 1),
  () => 1,
  (i) => (i.life === "waits" ? 2 : i.life === "moves" ? 1 : 0),
  (i) => (i.life === "waits" || i.life === "moves" ? 1 : 0),
  (i) => (i.life === "waits" ? 1 : 0),
];

/** All roads on a field of `w` by `h`. `lit` are what is looked for: these speak then, and nobody else. */
export function waysOf(groups: readonly Group[], w: number, h: number, edge: number, lit: ReadonlySet<string> | null = null): Ways {
  const parts = edge + Math.max(inLetters(NAMES_PX), (w - 2 * edge) * NAMES);
  const most = Math.max(0, ...groups.map((g) => g.items.filter(isOver).length));
  const meets = w - edge - Math.max(26, most * ENDED_PX + 14);
  const bend = (meets - parts) * BEND;
  const [begin, end] = [parts + bend, meets - bend];

  const lanes = groups.map((group) => ({ group, items: group.items.filter((i) => !isOver(i)).sort(byFar) }));
  const letters = inLetters(1);
  const at = (t: number): Sizes => Object.fromEntries((Object.keys(TIGHT) as (keyof Sizes)[]).map((k) => [k, (TIGHT[k] + (ROOMY[k] - TIGHT[k]) * t) * (k === "quiet" || k === "gap" ? 1 : letters)])) as unknown as Sizes;
  const laneHigh = (items: readonly Item[], says: (i: Item) => Speaks, s: Sizes) => Math.max(s.kind, items.reduce((all, i) => all + highOf(says(i), s), 0));
  const total = (says: (i: Item) => Speaks, s: Sizes) => lanes.reduce((all, l) => all + laneHigh(l.items, says, s), 0) + s.gap * Math.max(0, lanes.length - 1);
  const firsts = new Set(groups.flatMap((g) => g.items.find((i) => i.life === "waits")?.id ?? []));
  const first = (i: Item): Speaks => (firsts.has(i.id) ? 1 : 0);
  const tight = at(0.12);
  const least = PLANS[PLANS.length - 1]!;
  const says = lit ? (i: Item): Speaks => (lit.has(i.id) ? 1 : 0) : (PLANS.find((p) => total(p, tight) <= h) ?? (total(least, at(0)) <= h ? least : first));
  // as roomy as the field allows, and where even the least is too much, everything gives way alike
  let [low, high] = [0, 1];
  for (let i = 0; i < 18; i++) {
    const t = (low + high) / 2;
    if (total(says, at(t)) <= h) low = t;
    else high = t;
  }
  const sizes = at(low);
  const used = total(says, sizes);
  const by = Math.min(1, h / used);
  let y = Math.max(0, (h - used) * 0.42);
  const ways = lanes.map(({ group, items }): Way => {
    const need = items.reduce((all, i) => all + highOf(says(i), sizes), 0) * by;
    const lane = laneHigh(items, says, sizes) * by;
    let at_ = y + (lane - need) / 2;
    let was = Infinity;
    const strands = items.map((item): Strand => {
      const mine = highOf(says(item), sizes) * by;
      at_ += mine;
      const far = farOf(item);
      const x = far === null ? begin : Math.max(begin, Math.min(begin + (end - begin) * far, was - FRONT_PX));
      was = x;
      const wide = says(item) ? nameWide(item) : 0;
      // a name that has no room behind its head stands before it
      return { item, x, y: at_ - mine / 2, says: says(item), wide, before: x + wide + 24 > w - edge * 0.5 };
    });
    const way: Way = { group, mid: y + lane / 2, from: y, to: y + lane, strands, ended: [] };
    way.ended = group.items.filter(isOver).map((item, k) => ({ item, x: meets + 16 + k * ENDED_PX, y: way.mid }));
    y += lane + sizes.gap * by;
    return way;
  });
  return { ways, parts, meets, begin, end };
}

/** A strand as far as it is walked, and what is not walked yet. `x` turns a place round where the page is read from the
 *  right; what is said behind the head has no line through it. */
export function strandOf({ x: at, y, wide, says, before, item }: Strand, mid: number, { parts, meets, begin, end }: Ways, x: (at: number) => number): { done: string; ahead: string } {
  const f = (v: number) => v.toFixed(1);
  const [a, b, c, d] = [x(parts), x((parts + begin) / 2), x(begin), x((end + meets) / 2)];
  const done = `M${f(a)} ${f(mid)}C${f(b)} ${f(mid)} ${f(b)} ${f(y)} ${f(c)} ${f(y)}H${f(x(at))}`;
  // no road is seen there yet: only that it is under way
  if (!item.steps.length) return { done, ahead: "" };
  const from = Math.min(end, at + (says && !before ? wide + 26 : 9));
  return { done, ahead: `M${f(x(from))} ${f(y)}H${f(x(end))}C${f(d)} ${f(y)} ${f(d)} ${f(mid)} ${f(x(meets))} ${f(mid)}` };
}

/** Where the steps of a road stand along its strand. */
export const stepsAt = (item: Pick<Item, "steps">, { begin, end }: Ways): number[] => item.steps.map((_, i) => begin + ((end - begin) * (i + 0.5)) / item.steps.length);
