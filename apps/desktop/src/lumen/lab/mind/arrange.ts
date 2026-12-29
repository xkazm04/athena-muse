// Where each branch of the map stands, from the real sizes of its words. Two sides; on each the areas one under the other,
// every branch with all that is unfolded of it in a block of its own, so no words can lie over others. The higher or lower
// an area stands beside the middle, the further out it begins: its branch rises first and bends then. The middle is at 0, 0.
// All in px at 100 %. Pure.

import type { Box, Spot } from "../../canvas/types";
import { canFold, hidden, shown, type Folds } from "./folds";
import { HEART, isFree, wayIn, type Side, type Tree, type TwigKind } from "./tree";

export interface WordsSize {
  w: number;
  h: number;
  /** Of its name alone: how high, and how wide its words are. Its line runs under the name. */
  th: number;
  tw: number;
  /** Px beyond its words that "5 more" takes at most; not given where nothing hangs on it. */
  more?: number;
}
export type Sizes = ReadonlyMap<string, WordsSize>;
/** How an area's branch leaves the middle. */
export interface Root {
  /** Upwards, downwards, or from its side. */
  rise: 1 | -1 | 0;
  /** Where on the upper or lower rim, from its middle. */
  x: number;
  /** How wide its strands lie there side by side. */
  wide: number;
}
export interface Placed extends WordsSize {
  x: number;
  y: number;
}
export interface Laid {
  at: ReadonlyMap<string, Placed>;
  roots: ReadonlyMap<string, Root>;
}

/** Between the branches of one, by what they hang on, and once more beside one that branches itself. */
const GAP: Record<TwigKind, number> = { heart: 0, area: 30, one: 20, sub: 18, ask: 18, idea: 18 };
const FORK = 14;
/** From the end of its words to where the next ones begin; more where it says how many more there are. */
const STEP: Record<TwigKind, number> = { heart: 0, area: 58, one: 62, sub: 58, ask: 60, idea: 58 };
const BADGE = 38;
/** Px beside a branch for the word at its end: what folds it, or how many more there are. */
export const badgeOf = (size: Pick<WordsSize, "more">, folded: boolean): number => (folded ? Math.max(BADGE, size.more ?? 0) : BADGE);
/** From the name to its line, and what a branch keeps free under its words. */
export const LINE = 4;
const FOOT = 8;
/** Between two areas, and from the middle to an area: with what carries it only, and with more. */
const AREAS = { near: 38, wide: 84 };
const OUT = { near: { beside: 104, past: 26 }, wide: { beside: 200, past: 80 } };
/** An area that stands above or below the middle by more than this lets it begin nearer; then it leans out, by so much a px. */
const PAST = 70;
const LEAN = { by: 0.34, most: 460 };
/** An area whose line passes the middle's rim by this leaves it upwards or downwards. */
const RISES = 24;
/** Px of strands at the root, by what hangs there. */
const STRANDS = { each: 2.2, least: 9, most: 46, side: { least: 8, most: 34 }, gap: 12, begin: 7 };

interface Block {
  at: { id: string; x: number; y: number }[];
  h: number;
  /** Where the line of its own words runs, from its top. */
  line: number;
  forks: boolean;
}

export function arrange(tree: Tree, folds: Folds, sizes: Sizes, offs: ReadonlyMap<string, Spot> = new Map()): Laid {
  const size = (id: string) => sizes.get(id)!;
  const lineOf = (id: string) => size(id).th + LINE;

  const block = (id: string): Block => {
    const { kind } = tree.twigs.get(id)!;
    const rows: (Block & { y: number })[] = [];
    let y = 0;
    for (const k of shown(tree, folds, id)) {
      if (isFree(tree, offs, k)) continue;
      const b = block(k);
      const last = rows[rows.length - 1];
      if (last) y += GAP[kind] + (b.forks || last.forks ? FORK : 0);
      rows.push({ ...b, y });
      y += b.h;
    }
    const line = lineOf(id);
    const [first, last] = [rows[0], rows[rows.length - 1]];
    // its line runs into the middle of theirs
    const own = first ? (first.y + first.line + last!.y + last!.line) / 2 - line : 0;
    const shift = Math.max(0, -own);
    const top = Math.max(0, own);
    const reach = size(id).w + STEP[kind] + (canFold(tree, id) ? badgeOf(size(id), hidden(tree, folds, id) > 0) : 0);
    return {
      at: [{ id, x: 0, y: top }, ...rows.flatMap((r) => r.at.map((p) => ({ id: p.id, x: p.x + reach, y: p.y + r.y + shift })))],
      h: Math.max(top + size(id).h + FOOT, y + shift),
      line: top + line,
      forks: rows.length > 1,
    };
  };

  const heart = size(HEART);
  const at = new Map<string, Placed>([[HEART, { ...heart, x: -heart.w / 2, y: -heart.h / 2 }]]);
  const roots = new Map<string, Root>();
  const near = folds.depth === 1;
  /** What was moved goes with what it hangs on; what stands free hangs on nothing. */
  const wayOf = (id: string): string[] => {
    const way = wayIn(tree, id);
    const free = way.findIndex((up) => isFree(tree, offs, up));
    return free < 0 ? way : way.slice(0, free);
  };
  const offOf = (id: string): Spot => wayOf(id).reduce((sum, up) => ({ x: sum.x + (offs.get(up)?.x ?? 0), y: sum.y + (offs.get(up)?.y ?? 0) }), { x: 0, y: 0 });

  for (const side of [1, -1] as const) {
    const row = tree.roots.filter((id) => tree.twigs.get(id)!.side === side);
    // round the middle: down the one side and up the other
    if (side < 0) row.reverse();
    const blocks = row.map(block);
    const gap = near ? AREAS.near : AREAS.wide;
    let y = -(blocks.reduce((n, b) => n + b.h, 0) + gap * (blocks.length - 1)) / 2;
    const rising: { id: string; rise: 1 | -1; far: number }[] = [];
    row.forEach((id, i) => {
      const b = blocks[i]!;
      const clear = heart.h / 2 + PAST;
      const past = y > clear ? y - clear : y + b.h < -clear ? -clear - y - b.h : 0;
      const out = near ? OUT.near : OUT.wide;
      const from = heart.w / 2 + (past ? out.past : out.beside) + Math.min(LEAN.most, past * LEAN.by);
      for (const p of b.at) {
        const off = offOf(p.id);
        const x = from + p.x;
        at.set(p.id, { ...size(p.id), x: (side > 0 ? x : -x - size(p.id).w) + off.x, y: y + p.y + off.y });
      }
      const line = y + b.line;
      const rise = line < -heart.h / 2 - RISES ? -1 : line > heart.h / 2 + RISES ? 1 : 0;
      if (rise) rising.push({ id, rise, far: Math.abs(line) });
      else roots.set(id, { rise, x: 0, wide: strands(tree, id, STRANDS.side.least, STRANDS.side.most) });
      y += b.h + gap;
    });
    for (const rise of [-1, 1] as const) rootsOn(tree, rising.filter((r) => r.rise === rise), heart.w / 2, side).forEach((r, id) => roots.set(id, r));
  }
  for (const twig of tree.twigs.values()) {
    if (!isFree(tree, offs, twig.id) || !shown(tree, folds, twig.up!).includes(twig.id)) continue;
    const [spot, b] = [offs.get(twig.id)!, block(twig.id)];
    const top = b.at[0]!.y;
    const its = b.at.map((p): [string, Placed] => {
      const off = offOf(p.id);
      return [p.id, { ...size(p.id), x: spot.x + (twig.side > 0 ? p.x : size(twig.id).w - p.x - size(p.id).w) + off.x, y: spot.y + p.y - top + off.y }];
    });
    // where a branch came to stand since, it stands beside that
    const aside = besideThem(its.map(([, p]) => p), [...at.values()], { x: 0, y: 0 });
    for (const [id, p] of its) at.set(id, { ...p, x: p.x + aside.x, y: p.y + aside.y });
  }
  return { at, roots };
}

const strands = (tree: Tree, id: string, least: number, most: number): number => Math.max(least, Math.min(most, (1 + tree.twigs.get(id)!.below) * STRANDS.each));

/** Side by side along one half of a rim, the furthest at the middle: so no two of them cross. */
function rootsOn(tree: Tree, row: readonly { id: string; rise: 1 | -1; far: number }[], half: number, side: Side): Map<string, Root> {
  const sorted = [...row].sort((a, b) => b.far - a.far);
  const wide = sorted.map((r) => strands(tree, r.id, STRANDS.least, STRANDS.most));
  const all = wide.reduce((n, w) => n + w, 0) + STRANDS.gap * sorted.length;
  const q = Math.min(1, (half + 14) / all);
  const out = new Map<string, Root>();
  let x = STRANDS.begin;
  sorted.forEach((r, i) => {
    const w = wide[i]! * q;
    out.set(r.id, { rise: r.rise, x: side * (x + w / 2), wide: w });
    x += w + STRANDS.gap * q;
  });
  return out;
}

/** Px between two names a hand puts beside each other, and in what steps and how far a free place is looked for. */
const AIR = 6;
const TRY = { step: 12, most: 480 };
/** The way nearest to `by` on which none of `moving` comes to lie on one of `standing`; `by` itself where there is none. */
export function besideThem(moving: readonly Box[], standing: readonly Box[], by: Spot): Spot {
  const free = (d: Spot) => moving.every((m) => standing.every((s) => m.x + d.x >= s.x + s.w + AIR || s.x >= m.x + d.x + m.w + AIR || m.y + d.y >= s.y + s.h + AIR || s.y >= m.y + d.y + m.h + AIR));
  if (free(by)) return by;
  for (let r = TRY.step; r <= TRY.most; r += TRY.step)
    for (let i = 0; i < 16; i++) {
      // up and down first: names are wide and low
      const a = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8 + Math.PI / 2;
      const to = { x: Math.round(by.x + Math.cos(a) * r), y: Math.round(by.y + Math.sin(a) * r) };
      if (free(to)) return to;
    }
  return by;
}

export function boundsOf(at: Iterable<Box>): Box {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of at) [l, t, r, b] = [Math.min(l, p.x), Math.min(t, p.y), Math.max(r, p.x + p.w), Math.max(b, p.y + p.h)];
  return { x: l, y: t, w: r - l, h: b - t };
}
