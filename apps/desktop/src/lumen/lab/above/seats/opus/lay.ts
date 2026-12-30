// The page seen from a height. The middle is a band across the window; the areas hang on it, half above and half below, each
// over as many of the page's columns as it needs. Inside an area its places run down the columns in their own order, as words
// run through a newspaper. Those with room stand as names, the others as short lines, as print does from far away. So nothing
// moves far when a place is added: what follows it moves on by a line. Pure.

import type { Node, Shape } from "./shape";

/** 0 is a line that stands for a name, 1 a name, 2 the name of a group, 3 the name of an area. */
export type Level = 0 | 1 | 2 | 3;
export interface Letters {
  /** Everything is measured against the person's own size of letters: 1 is the usual one. */
  scale: number;
  measure: (text: string, level: Level, strong: boolean) => number;
}
export const TYPE = {
  1: { size: 15, line: 19 },
  2: { size: 17, line: 22 },
  3: { size: 24, line: 30 },
} as const;
/** An area's name in two lines, where it has a single narrow column. */
export const SMALL = { size: 18, line: 18 } as const;
/** From one line of lines to the next, and between two in a line. */
export const PITCH = 6;
const GAP = 5;
export const GUTTER = 22;
const PAGE = 26;
/** Over the columns of an area: its name, and the branch that leads to them. */
export const HEAD = 42;
/** The line over a column that goes on with what began in the one before. */
export const AGAIN = 20;

export interface Row {
  /** The place whose name it is, or the places whose lines stand in it. */
  ids: number[];
  level: Level;
  /** From the column's start. */
  x: number;
  /** For lines: where each starts in the row and how long it is. */
  xs?: number[];
  ws?: number[];
  words?: string[];
  about?: string[];
  /** Free room over it, which the first row of a column does not need. */
  pad: number;
  h: number;
  /** With everything that hangs on it, so that it is not torn apart where that can be helped. */
  block: number;
  col: number;
  y: number;
}
export interface Col {
  x: number;
  /** Above the band or below it. */
  low: boolean;
  region: number;
  rows: Row[];
  /** What its first rows still belong to, when that began in the column before. */
  again?: string;
}
export interface Region {
  root: number;
  from: number;
  to: number;
  low: boolean;
  words: string[];
  small: boolean;
}
export interface Laid {
  root: number;
  wide: number;
  high: number;
  band: number;
  colW: number;
  /** Room for rows in a column. */
  colH: number;
  cols: Col[];
  regions: Region[];
  letters: Letters;
}

/** Broken into at most `most` lines; what does not fit ends in three dots. */
export function wrap(text: string, width: number, most: number, measure: (t: string) => number): string[] {
  const all = text.trim().replace(/\s+/g, " ");
  if (!all) return [];
  if (measure(all) <= width) return [all];
  const lines: string[] = [];
  let line = "";
  const cut = (t: string): string => {
    let s = t;
    while (s.length > 1 && measure(`${s}…`) > width) s = s.slice(0, -1);
    // rather a word less than half of one
    const word = s === t ? -1 : s.lastIndexOf(" ");
    if (word > s.length * 0.45 && t[s.length] !== " ") s = s.slice(0, word);
    return `${s.trimEnd()}…`;
  };
  const words = all.split(" ");
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const next = line ? `${line} ${w}` : w;
    if (measure(next) <= width) {
      line = next;
      continue;
    }
    if (lines.length === most - 1) return [...lines, cut(line ? next : w)];
    if (line) lines.push(line);
    // a word wider than the column is cut and not pushed out of it
    line = measure(w) > width ? cut(w) : w;
  }
  if (line) lines.push(line);
  return lines;
}

const STEP = 1.12;
/** The next step up of a coarse scale: a design grows into the room it has, and only then gets more. */
export const roomy = (n: number): number => (n <= 1 ? 1 : Math.pow(STEP, Math.ceil(Math.log(n) / Math.log(STEP) - 1e-9)));

/** How much of a group is written out: 2n names all down to n under it, 2n-1 only those of them that hold more. */
interface Way {
  detail: number;
  about: boolean;
  /** Its name has one line, and may end in dots. */
  cut?: boolean;
}

/** What gives way first where there is little room: the lines come nearer to each other, then the names of the groups, then
 *  those of the groups that hold nothing are lines as well, and at last all of them. */
const STEPS = [[0, 1], [0, 0.85], [0, 0.7], [0, 0.58], [0, 0.48], [0, 0.4], [0, 0.33], [1, 0.48], [1, 0.36], [2, 0.48], [2, 0.33], [3, 0.33]] as const;

interface Filled {
  cols: Row[][];
  again: (string | undefined)[];
}

export function lay(shape: Shape, root: number, wide: number, high: number, band: number, letters: Letters): Laid {
  const { nodes, order } = shape;
  const k = letters.scale;
  const inner = Math.max(240, wide - 2 * PAGE * k);
  const count = Math.max(1, Math.floor((inner + GUTTER * k) / (170 * k)));
  const colW = (inner + GUTTER * k) / count - GUTTER * k;
  const colH = Math.max(60, (high - band) / 2 - HEAD * k - 10);
  const kept = new Map<string, Row[]>();

  const rowsOf = (g: number, { detail, about, cut }: Way, tight: number, close = 0): Row[] => {
    const key = `${g}|${detail}|${about ? 1 : 0}|${cut ? 1 : 0}|${tight}|${close}`;
    const had = kept.get(key);
    if (had) return had;
    const rows: Row[] = [];
    const name = (n: Node, level: 1 | 2, x: number, pad: number): void => {
      const strong = level === 2 && n.kids.length > 0;
      const words = wrap(n.place.name, colW - x, cut ? 1 : 3, (t) => letters.measure(t, level, strong));
      const says = about && n.place.text ? wrap(n.place.text, colW - x, 6, (t) => letters.measure(t, 1, false)) : [];
      const h = pad + (words.length * TYPE[level].line + says.length * TYPE[1].line + (says.length ? 6 : 0)) * k;
      rows.push({ ids: [n.i], level, x, words, about: says.length ? says : undefined, pad, h, block: h, col: 0, y: 0 });
    };
    let row: Row | null = null;
    const line = (n: Node, x: number): void => {
      const w = Math.max(7, Math.min(46, 3 + n.place.name.length * 1.95 + (n.kids.length ? 7 : 0))) * k * tight;
      const used = row ? row.xs![row.xs!.length - 1]! + row.ws![row.ws!.length - 1]! + GAP * k * Math.sqrt(tight) : 0;
      if (!row || used + w > colW - x) {
        row = { ids: [n.i], level: 0, x, xs: [0], ws: [Math.min(w, colW - x)], pad: row ? 0 : 3, h: PITCH * k * tight + (row ? 0 : 3), block: 0, col: 0, y: 0 };
        rows.push(row);
      } else {
        row.ids.push(n.i);
        row.xs!.push(used);
        row.ws!.push(w);
      }
    };
    const go = (kids: readonly number[], deep: number, x: number): void => {
      for (const i of kids) {
        const n = nodes[i]!;
        if (detail >= 2 * deep || (detail === 2 * deep - 1 && n.kids.length > 0)) {
          row = null;
          name(n, 1, x, deep === 1 ? 2 : 1);
          const from = rows.length - 1;
          go(n.kids, deep + 1, Math.min(x + 12 * k, 40 * k));
          rows[from]!.block = tall(rows.slice(from));
          row = null;
        } else for (let o = n.nth; o < n.end; o++) line(nodes[order[o]!]!, x);
      }
    };
    const top = nodes[g]!;
    if (detail < 0) for (let o = top.nth; o < top.end; o++) line(nodes[order[o]!]!, 0);
    else {
      name(top, 2, 0, (close ? 2 : 9) * k);
      go(top.kids, 1, 13 * k);
    }
    // the last line of a group keeps its distance from the next name
    if (rows.length > 1) rows[rows.length - 1]!.h += 2 * k;
    rows[0]!.block = tall(rows);
    kept.set(key, rows);
    return rows;
  };
  const tall = (rows: readonly Row[]): number => rows.reduce((s, r) => s + r.h, 0);
  const deepest = (g: number): number => {
    let d = 0;
    for (let o = nodes[g]!.nth; o < nodes[g]!.end; o++) d = Math.max(d, nodes[order[o]!]!.depth - nodes[g]!.depth);
    return d;
  };

  /** Down the columns in order. A name is never the last of its column when something hangs on it. */
  const flow = (rows: readonly Row[], limit: number, most: number): { col: number; y: number }[] | null => {
    const out: { col: number; y: number }[] = [];
    let [col, y] = [0, 0];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      const next = rows[i + 1];
      // what hangs together stands together, unless it is most of a column: then its name takes at least the first of it along
      const take = r.block <= limit * 0.6 ? Math.max(r.h, r.block) : r.h + (next && next.level < r.level ? Math.min(Math.max(next.h, next.block <= limit * 0.6 ? next.block : 0), limit * 0.4) : 0);
      if (y > 0 && y + take > limit + 0.5) {
        col += 1;
        y = r.x > 0 ? AGAIN * k : 0;
      }
      if (col >= most) return null;
      const lift = y === 0 ? r.pad : 0;
      out.push({ col, y: y - lift });
      y += r.h - lift;
    }
    return out;
  };

  const cutOff = (rows: readonly Row[], limit: number, most: number): Row[][] => {
    const cols: Row[][] = Array.from({ length: most }, () => []);
    let [col, y] = [0, 0];
    for (const r of rows) {
      if (y > 0 && y + r.h > limit) [col, y] = [col + 1, 0];
      if (col >= most) break;
      cols[col]!.push({ ...r, col, y });
      y += r.h;
    }
    return cols;
  };

  /** As much of it written out as `most` columns hold. */
  const fill = (groups: readonly number[], most: number): Filled => {
    const room = most * colH;
    for (const [close, tight] of STEPS) {
      const ways: Way[] = groups.map((g) => ({ detail: close > 2 || (close > 1 && !nodes[g]!.kids.length) ? -1 : 0, about: false, cut: close > 0 }));
      const rowsAll = (): Row[] => groups.flatMap((g, i) => rowsOf(g, ways[i]!, tight, close));
      if (!flow(rowsAll(), colH, most)) {
        if (close < 3) continue;
        // not even as the thinnest lines: what is left over is not drawn. The window is far too small for this design
        return { cols: cutOff(rowsAll(), colH, most), again: [] };
      }
      let used = tall(rowsAll());
      const deep = groups.map(deepest);
      const steps: [number, Way][] = [];
      // where even the names had to give way, those that hold the most get theirs back first, then in full
      if (close > 1) groups.map((g, i) => [i, nodes[g]!.size] as const).sort((a, b) => b[1] - a[1]).forEach(([i]) => ways[i]!.detail < 0 && steps.push([i, { detail: 0, about: false, cut: true }]));
      if (close > 0) groups.forEach((_, i) => steps.push([i, { detail: 0, about: false }]));
      const max = Math.max(0, ...deep) * 2;
      for (let d = 1; d <= max; d++) groups.forEach((_, i) => d <= deep[i]! * 2 && steps.push([i, { detail: d, about: false }]));
      let whole = true;
      for (const [i, way] of steps) {
        const was = ways[i]!;
        // a step is only taken from the one before it: a group left at its lines stays there
        const next = was.detail < 0 ? way.detail === 0 : was.cut ? way.detail === 0 && !way.cut : was.detail >= way.detail - 2;
        const more = next ? tall(rowsOf(groups[i]!, way, tight, close)) - tall(rowsOf(groups[i]!, was, tight, close)) : Infinity;
        if (used + more > room * 0.985) {
          whole = false;
          continue;
        }
        ways[i] = way;
        if (used + more > room * 0.8 && !flow(rowsAll(), colH, most)) {
          ways[i] = was;
          whole = false;
        } else used += more;
      }
      // what places say is read of all of them or of none
      if (whole) {
        const had = [...ways];
        ways.forEach((w, i) => (ways[i] = { ...w, about: true }));
        if (flow(rowsAll(), colH, most)) used = tall(rowsAll());
        else had.forEach((w, i) => (ways[i] = w));
      }
      const rows = rowsAll();
      // even columns, in coarse steps: a line more does not break them anew
      let [low, up] = [Math.min(colH, used / most), colH];
      for (let n = 0; n < 9; n++) {
        const mid = (low + up) / 2;
        if (flow(rows, mid, most)) up = mid;
        else low = mid;
      }
      const spots = flow(rows, Math.min(colH, Math.ceil(up / 28) * 28), most) ?? flow(rows, colH, most)!;
      const cols: Row[][] = Array.from({ length: most }, () => []);
      const again: (string | undefined)[] = [];
      rows.forEach((r, i) => {
        const c = spots[i]!.col;
        if (!cols[c]!.length && r.x > 0) {
          let o = i - 1;
          while (o > 0 && (rows[o]!.level === 0 || rows[o]!.x >= r.x)) o--;
          again[c] = nodes[rows[o]!.ids[0]!]!.place.name;
        }
        cols[c]!.push({ ...r, col: c, y: spots[i]!.y });
      });
      return { cols, again };
    }
    return { cols: [], again: [] };
  };

  const xOf = (c: number): number => PAGE * k + c * (colW + GUTTER * k);
  const out: Laid = { root, wide, high, band, colW, colH, cols: [], regions: [], letters };
  const put = (r: number, groups: readonly number[], from: number, most: number, low: boolean | null): void => {
    const { cols, again } = fill(groups, low === null ? most * 2 : most);
    const region = out.regions.length;
    const add = (part: Row[][], lowly: boolean, words: string[], first: number): void => {
      out.regions.push({ root: r, from: out.cols.length, to: out.cols.length + part.length - 1, low: lowly, words, small });
      part.forEach((rows, c) => out.cols.push({ x: xOf(from + c), low: lowly, region: region + (lowly && low === null ? 1 : 0), rows, again: again[first + c] === undefined ? undefined : wrap(`${again[first + c]} …`, colW, 1, (t) => letters.measure(t, 1, false))[0] }));
    };
    const n = nodes[r]!;
    const room = most * (colW + GUTTER * k) - GUTTER * k;
    const small = letters.measure(n.place.name, 3, false) > room;
    // the smaller letters are measured as the large ones and taken down
    const words = wrap(n.place.name, room, small ? 2 : 1, (t) => letters.measure(t, 3, false) * (small ? SMALL.size / TYPE[3].size : 1));
    if (low === null) {
      add(cols.slice(0, most), false, words, 0);
      add(cols.slice(most), true, [], most);
    } else add(cols, low, words, 0);
  };

  const areas = nodes[root]!.kids;
  if (root !== 0 || areas.length > 2 * count || areas.length < 2) {
    put(root, areas, 0, count, null);
    return out;
  }
  const most = areas.map((a) => Math.max(1, Math.ceil(tall(nodes[a]!.kids.flatMap((g) => rowsOf(g, { detail: 0, about: false }, 0.48))) / colH)));
  // width goes with how much an area holds; the small ones get more than their share, or they would be nothing
  const need = areas.map((a) => roomy(Math.pow(nodes[a]!.size, 0.6)));
  const sum = (from: number, to: number): number => need.slice(from, to).reduce((s, n) => s + n, 0);
  let cut = Math.ceil(areas.length / 2);
  let best = Infinity;
  for (let c = 1; c < areas.length; c++) {
    if (c > count || areas.length - c > count) continue;
    const off = Math.abs(sum(0, c) - sum(c, areas.length));
    if (off < best - 0.01) [cut, best] = [c, off];
  }
  for (const [from, to, low] of [[0, cut, false], [cut, areas.length, true]] as const) {
    const share = shareOut(need.slice(from, to), most.slice(from, to), count);
    let c = 0;
    for (let a = from; a < to; a++) {
      put(areas[a]!, nodes[areas[a]!]!.kids, c, share[a - from]!, low);
      c += share[a - from]!;
    }
  }
  return out;
}

/** Whole columns by need, each at least one, and as many as its lines take where that is possible. */
export function shareOut(need: readonly number[], least: readonly number[], count: number): number[] {
  const got = need.map(() => 1);
  for (let left = count - need.length; left > 0; left--) {
    let to = 0;
    let most = -1;
    need.forEach((n, i) => {
      const want = n / (got[i]! + 0.5) + (got[i]! < least[i]! ? 1e6 : 0);
      if (want > most) [to, most] = [i, want];
    });
    got[to]! += 1;
  }
  return got;
}
