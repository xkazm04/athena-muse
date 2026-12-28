// What stands in the ring while nothing is looked at: the name, how much there is, and what waits in it. All of it stays
// inside the ring and clear of its threads: the name gets smaller first, then the words get shorter, and what presses
// least goes last. Pure.

import type { Ink } from "./mapCrown";
import type { Lens } from "./mapPlan";

export interface Piece {
  id: string;
  words: string;
  /** Said where the whole has no room. */
  short?: string;
  /** A sign stands before the words. */
  sign?: boolean;
  /** Only said: it has a line for itself, and is no button. */
  plain?: boolean;
}

export interface Heart {
  /** The letters of the name, and the width it is set in. */
  size: number;
  width: number;
  /** How much there is, is said; and what can be done about it stands on the same line. */
  count: boolean;
  side: boolean;
  /** The words are the short ones; and those of what stands at the side too: they are cut last. */
  short: boolean;
  brief: boolean;
  /** What waits, row by row. */
  rows: string[][];
}

/** The letters a name in the ring may have, and those of a whole sentence, by the app's smallest. */
const NAMES = [1.84, 1.62, 1.46, 1.3] as const;
const SENTENCES = [1.6, 1.42, 1.26, 1.12] as const;
/** Px of a line of the small words, of a row of what waits, and between two of anything. */
export const SMALL_LINE = 1.36;
export const CHIP = 1.72;
export const CHIP_SIDE = 7;
const SIGN = 16;
const GAP = 4;
/** The part of the ring that words may fill, and what is round at its ends: outside of it run the threads. */
const CLEAR = 0.84;
const ROUND = 0.89;

const across = (lens: Lens, y: number, clear = CLEAR): number => 2 * lens.rx * clear * Math.sqrt(Math.max(0, 1 - (y / (lens.ry * clear)) ** 2));

export interface Said {
  name: string;
  pieces: readonly Piece[];
  /** How much there is: said if it can be. */
  count: string | null;
  /** Stands beside the count, or after all the others where that has no room. It never goes. */
  side?: Piece | null;
  /** A line stands over the name: the way back. */
  over: boolean;
  /** It is a whole sentence and no name. */
  sentence?: boolean;
}
export interface Faces {
  ink: Ink;
  /** The name's own face. */
  head: Ink;
  weight: number;
  floor: number;
}

export function heartOf(said: Said, lens: Lens, faces: Faces): Heart {
  const sizes = (said.sentence ? SENTENCES : NAMES).map((k) => Math.round(k * faces.floor * 2) / 2);
  const last = sizes.length - 1;
  const tries: { size: number; count: boolean; short: boolean; n: number; lines?: number }[] = [];
  const n = said.pieces.length;
  // a name on one line, a little smaller, is calmer than a larger one on two
  if (said.count && !said.sentence) for (const size of sizes.slice(0, 3)) tries.push({ size, count: true, short: false, n, lines: 1 });
  if (said.count) for (const size of sizes) tries.push({ size, count: true, short: false, n });
  if (said.count) for (const size of sizes.slice(1)) tries.push({ size, count: true, short: true, n });
  for (const size of sizes.slice(said.count ? 1 : 0)) tries.push({ size, count: false, short: false, n });
  for (const size of sizes.slice(1)) tries.push({ size, count: false, short: true, n });
  for (let less = n - 1; less >= 0; less--) tries.push({ size: sizes[last]!, count: false, short: true, n: less });
  for (const t of tries)
    for (const brief of t.short && said.side ? [false, true] : [t.short]) {
      const one = laid(said, t.size, t.count, t.short, brief, t.n, lens, faces, t.lines);
      if (one) return one;
    }
  return { size: sizes[last]!, width: Math.round(lens.rx * 1.6), count: false, side: false, short: true, brief: true, rows: [] };
}

function laid(said: Said, size: number, count: boolean, short: boolean, brief: boolean, n: number, lens: Lens, { ink, head, weight, floor }: Faces, most = said.sentence ? 12 : 3): Heart | null {
  const small = Math.max(floor, 12.5);
  const line = Math.round(small * SMALL_LINE);
  const side = count && said.side ? said.side : null;
  const pieces = [...said.pieces.slice(0, n), ...(said.side && !side ? [said.side] : [])];
  const plain = said.pieces.some((p) => p.plain);
  const chip = plain ? line : Math.round(small * CHIP);
  const widthOf = (p: Piece) => ink.wide(((p === said.side ? brief : short) && p.short) || p.words, 500, small) + (p.plain ? 0 : 2 * CHIP_SIDE) + (p.sign ? SIGN : 0) + 1;
  const wide = pieces.map(widthOf);
  const sum = count ? { h: side ? chip : line, wide: ink.wide(said.count!, 450, small) + (side ? 2 * GAP + widthOf(side) : 0) } : null;
  const all = 2 * lens.ry * ROUND;
  const tall = Math.round(size * (said.sentence ? 1.3 : 1.12));
  const k = pieces.length;
  for (let rows = plain ? k : k ? 1 : 0; rows <= Math.min(3, k); rows++)
    for (let lines = 1; lines <= most; lines++) {
      const above = said.over ? line + GAP : 0;
      const title = lines * tall;
      const under = title + (sum ? GAP + sum.h : 0);
      const h = above + under + (rows ? GAP + rows * chip + (rows - 1) * GAP : 0);
      if (h > all) break;
      const top = -h / 2 + above;
      const room = Math.min(across(lens, top + tall * 0.2), across(lens, top + title));
      const width = balanced(said.name, head, weight, size, lines, room);
      if (width === null) continue;
      if (sum && sum.wide > Math.min(across(lens, top + title + GAP + 3), across(lens, top + under - 3))) continue;
      const set = filled(wide, rows, top + under + GAP, chip, lens);
      if (set) return { size, width, count, side: !!side, short, brief, rows: set.map((r) => r.map((i) => pieces[i]!.id)) };
    }
  return null;
}

/** The narrowest width in which words take no more than so many lines, so that these are about alike; null when even all
 *  the room is too narrow. */
function balanced(words: string, ink: Ink, weight: number, size: number, lines: number, room: number): number | null {
  const fits = (w: number) => {
    const f = ink.fill(words, weight, size, w);
    return f.lines <= lines && f.wide <= w + 0.5;
  };
  if (room < size * 2 || !fits(room)) return null;
  // never narrower than its longest word, while there is room for that: a word is not broken to even out two lines
  const longest = Math.max(...words.split(/\s+/).map((word) => ink.wide(word, weight, size)));
  let lo = Math.max(size * 2, longest <= room ? longest : 0);
  let hi = room;
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return Math.min(Math.ceil(hi) + 2, Math.floor(room));
}

/** Puts pieces into so many rows, one after the other, each no wider than the ring is there; null when they do not fit. */
function filled(wide: readonly number[], rows: number, from: number, chip: number, lens: Lens): number[][] | null {
  const out: number[][] = [];
  let i = 0;
  for (let r = 0; r < rows; r++) {
    const y = from + r * (chip + GAP);
    const room = Math.min(across(lens, y + 4, ROUND), across(lens, y + chip - 4, ROUND));
    const row: number[] = [];
    let used = 0;
    // so that the rows below are not left empty
    const most = Math.ceil((wide.length - i) / (rows - r));
    for (; i < wide.length && row.length < Math.max(most, 1); i++) {
      if (used + (row.length ? GAP : 0) + wide[i]! > room) break;
      used += (row.length ? GAP : 0) + wide[i]!;
      row.push(i);
    }
    if (!row.length) return null;
    out.push(row);
  }
  return i === wide.length ? out : null;
}
