// Something is on the table: the places it is about stand out where they are, with words under them where they are read, and
// the rest sinks into lines. Columns and order stay; a place moves only up or down, and only when somebody needs its room. Pure.

import { AGAIN, HEAD, PITCH, SMALL, TYPE, wrap, type Laid, type Level } from "./lay";
import type { Shape } from "./shape";

export interface Lit {
  /** What is read under its name, when it is open. */
  says?: string;
  open?: boolean;
  /** Room for what one can do there. */
  acts?: boolean;
  /** Which stays longest where not all have room: the higher, the longer. */
  rank: number;
}
/** A place that is not in the design yet, under one that is. */
export interface Fresh {
  id: string;
  name: string;
  /** Index of the place that stands and that it would hang on. */
  on: number;
  deep: number;
  lit: Lit;
}
export interface Spot {
  x: number;
  y: number;
  w: number;
  level: Level;
  words: string[];
  about?: string[];
  /** How wide its area is, for what stands beside its name. */
  room?: number;
  /** The smaller letters of a long name over a narrow column. */
  small?: boolean;
  /** The line's thickness goes with the room it has. */
  tight: number;
}
/** One that stands out: drawn as words of its own, over the land. */
export interface Out {
  key: string;
  i: number;
  fresh?: Fresh;
  x: number;
  y: number;
  w: number;
  words: string[];
  says: string[];
  level: 1 | 2;
  acts: boolean;
  col: number;
  /** Not all of what is said had room. */
  cut: boolean;
  /** New ones under it that had no room. */
  more: number;
}
export interface Scene {
  laid: Laid;
  spots: (Spot | undefined)[];
  outs: Out[];
  /** Where each column's rows begin on the page. */
  tops: number[];
  sunk: boolean;
}

/** The nearest order-keeping places: each as near to where it wants to be as those round it allow. */
export function settle(want: readonly number[], high: readonly number[], weight: readonly number[], room: number): number[] {
  const n = want.length;
  const over: number[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    over.push(sum);
    sum += high[i]!;
  }
  const blocks: { mean: number; w: number; n: number }[] = [];
  for (let i = 0; i < n; i++) {
    let b = { mean: want[i]! - over[i]!, w: weight[i]!, n: 1 };
    while (blocks.length && blocks[blocks.length - 1]!.mean > b.mean) {
      const a = blocks.pop()!;
      b = { mean: (a.mean * a.w + b.mean * b.w) / (a.w + b.w), w: a.w + b.w, n: a.n + b.n };
    }
    blocks.push(b);
  }
  const free = Math.max(0, room - sum);
  const out: number[] = [];
  for (const b of blocks) for (let j = 0; j < b.n; j++) out.push(over[out.length]! + Math.min(free, Math.max(0, b.mean)));
  return out;
}

interface Item {
  want: number;
  h: number;
  weight: number;
  put: (y: number, h: number) => void;
  /** Smaller, and when: the lowest first. */
  less: { at: number; h: number; by?: number; thin?: boolean }[];
}
export interface Asked {
  lit: ReadonlyMap<number, Lit>;
  fresh: readonly Fresh[];
  /** The rest sinks into lines. */
  sink: boolean;
  /** The band as it is now; the land was laid out for a band of `laid.band`. */
  band: number;
  /** What a place is called when it stands out: with the name over it, when several have its own. */
  called: (i: number) => string;
}

export const ACTS = 52;
export function sceneOf(shape: Shape, laid: Laid, { lit, fresh, sink, band, called }: Asked): Scene {
  const { letters, colW } = laid;
  const k = letters.scale;
  const spots: (Spot | undefined)[] = new Array(shape.nodes.length).fill(undefined);
  const outs: Out[] = [];
  const tops: number[] = [];
  const hidden = new Map<number, number>();
  const mid = laid.high / 2;
  const head = HEAD_OF(laid);
  const under = new Map<number, Fresh[]>();
  for (const f of fresh) under.set(f.on, [...(under.get(f.on) ?? []), f]);

  // names of groups that hold something that stands out are kept, dim: one reads where one is
  const keeps = new Set<number>();
  for (const i of [...lit.keys(), ...under.keys()]) for (let n = shape.nodes[i]!; n.up > 0; n = shape.nodes[n.up]!) keeps.add(n.up);

  /** A line that is not the last of what is said. */
  const dots = (line: string, width: number): string => {
    let t = line.replace(/[\s.,;:]+$/, "");
    while (t.includes(" ") && letters.measure(`${t}…`, 1, false) > width) t = t.slice(0, t.lastIndexOf(" "));
    return `${t}…`;
  };
  laid.cols.forEach((col, c) => {
    const headless = col.low && !laid.regions[col.region]!.words.length;
    const lead = col.again ? AGAIN * k : 0;
    const top = (col.low ? mid + band / 2 + (headless ? 12 * k : head) : head) + lead;
    const room = (col.low ? laid.high : mid - band / 2) - top - 8;
    tops.push(top);
    const items: Item[] = [];
    const openAt: number[] = [];
    const stand = (i: number, f: Fresh | undefined, l: Lit, x: number, want: number, level: 1 | 2): void => {
      const strong = level === 2 && !!shape.nodes[i]?.kids.length;
      const words = wrap(f ? f.name : called(i), colW - x, 3, (t) => letters.measure(t, level, strong || !!l.open));
      const nameH = words.length * TYPE[level].line * k + 3;
      const says = l.open && l.says ? l.says.split("\n").flatMap((p) => wrap(p, colW - x, 12, (t) => letters.measure(t, 1, false))) : [];
      const full = nameH + (says.length ? says.length * 20 * k + 3 : 0) + (l.open && l.acts ? ACTS * k : 0) + (l.open ? 8 : 0);
      const key = f ? f.id : shape.nodes[i]!.id;
      const less: Item["less"] = [];
      // its words outlast the names of those that matter less: these stay as bright lines and say their name when pointed at
      if (full > nameH) less.push({ at: 50 + l.rank, h: nameH, by: 20 * k });
      less.push({ at: (l.rank >= 9 ? 70 : 30) + l.rank * 1.5 - (f ? f.deep * 3 : 0), h: f ? 0 : PITCH * k });
      if (!f) less.push({ at: 48, h: 4 * k, thin: true });
      if (l.open) openAt.push(items.length);
      items.push({
        want,
        h: full,
        weight: l.open ? 8 : 4,
        less,
        put: (y, h) => {
          if (h < nameH - 0.5) {
            if (!f) spots[i] = { x: col.x + x, y: top + y + 2, w: Math.min(34 * k, colW - x), level: 0, words: [], tight: 1 };
            else hidden.set(f.on, (hidden.get(f.on) ?? 0) + 1);
            return;
          }
          const lines = Math.max(0, Math.min(says.length, Math.floor((h - nameH - (l.acts ? ACTS * k : 0) - 8) / (20 * k))));
          const read = lines < says.length && lines > 0 ? [...says.slice(0, lines - 1), dots(says[lines - 1]!, colW - x)] : says.slice(0, lines);
          outs.push({ key, i, fresh: f, x: col.x + x, y: top + y, w: colW - x, words, says: read, level, acts: !!l.acts && h > nameH + 1, col: c, cut: lines < says.length, more: 0 });
          if (!f) spots[i] = { x: col.x + x, y: top + y, w: Math.max(...words.map((t) => letters.measure(t, level, strong)), 1), level, words, tight: 1 };
        },
      });
    };
    const news = (i: number, x: number, want: number): number => {
      let y = want;
      for (const f of under.get(i) ?? []) {
        stand(-1, f, f.lit, Math.min(x + (f.deep - 1) * 12 * k, 44 * k), y, 1);
        y += items[items.length - 1]!.h;
      }
      return y;
    };
    for (const r of col.rows) {
      const y = r.y + r.pad - lead;
      if (r.level > 0) {
        const i = r.ids[0]!;
        const l = lit.get(i);
        const level = r.level as 1 | 2;
        const lineH = TYPE[level].line * k;
        if (l) stand(i, undefined, l, r.x, y, level);
        else {
          const nameH = r.words!.length * lineH;
          const strong = level === 2 && shape.nodes[i]!.kids.length > 0;
          const w = Math.max(...r.words!.map((t) => letters.measure(t, level, strong)), 1);
          const lines = sink && !(level === 2 && keeps.has(i));
          items.push({
            want: lines ? y + lineH / 2 - 3 : y,
            h: lines ? PITCH * k : nameH + (r.about && !sink ? r.h - r.pad - nameH : 0),
            weight: level,
            less: lines ? [{ at: 5, h: 3 }, { at: 26, h: 1.6 }, { at: 45, h: 0 }] : [...(r.about ? [{ at: 1, h: nameH }] : []), { at: 10 + level * 5, h: PITCH * k }],
            put: (yy, h) => {
              if (h <= 0) return;
              const small = h < nameH - 0.5;
              spots[i] = { x: col.x + r.x, y: top + yy, w: small ? Math.min(w, 58 * k) : w, level: small ? 0 : level, words: r.words!, about: h > nameH + 1 ? r.about : undefined, tight: small ? Math.min(1, (h * 1.3) / (PITCH * k)) : 1 };
            },
          });
        }
        news(i, r.x + 12 * k, y + lineH);
        continue;
      }
      const tight = Math.min(1, (r.h - (r.pad ? 3 : 0)) / (PITCH * k));
      const lineH = Math.min(r.h, PITCH * k * tight);
      items.push({
        want: y,
        h: lineH,
        weight: 1,
        less: sink ? [{ at: 5, h: Math.min(lineH, 3) }, { at: 26, h: 1.6 }, { at: 45, h: 0 }] : [{ at: 26, h: Math.min(lineH, 3) }, { at: 45, h: 1.6 }],
        put: (yy, h) => r.ids.forEach((i, n) => {
          if (!lit.has(i) && h > 0) spots[i] = { x: col.x + r.x + r.xs![n]!, y: top + yy, w: r.ws![n]!, level: 0, words: [], tight: Math.min(tight, (h * 1.3) / (PITCH * k)) };
        }),
      });
      let below = y + lineH;
      for (const i of r.ids) {
        const l = lit.get(i);
        if (l) {
          stand(i, undefined, l, r.x, below, 1);
          below += items[items.length - 1]!.h;
        }
        below = news(i, r.x + 12 * k, below);
      }
    }
    let total = items.reduce((s, i) => s + i.h, 0);
    if (total > room) {
      // what is farthest from what is read gives way first
      const far = (n: number): number => (openAt.length ? Math.min(...openAt.map((o) => Math.abs(o - n))) : items.length - n) / (items.length + 1);
      const cuts = items.flatMap((it, n) => it.less.map((l) => ({ it, h: l.h, by: l.by, thin: l.thin, at: l.at - far(n) }))).sort((a, b) => a.at - b.at);
      for (const cut of cuts) {
        if (total <= room) break;
        if (cut.h >= cut.it.h) continue;
        // only what is a line already gets thinner
        if (cut.thin && cut.it.h > PITCH * k) continue;
        // words give way line by line, and two lines are the least that is worth reading
        const lines = cut.by ? cut.it.h - Math.ceil((total - room) / cut.by) * cut.by : 0;
        const to = cut.by && lines >= cut.h + cut.by * 2 + 8 ? lines : cut.h;
        total -= cut.it.h - to;
        cut.it.h = to;
      }
    }
    const ys = settle(items.map((i) => i.want), items.map((i) => i.h), items.map((i) => i.weight), room);
    items.forEach((it, n) => it.put(ys[n]!, it.h));
  });

  laid.regions.forEach((r) => {
    if (!r.words.length) return;
    const y = (r.low ? mid + band / 2 + 6 * k : 2) - (r.words.length > 1 ? 4 : 0);
    spots[r.root] = { x: laid.cols[r.from]!.x, y, w: Math.max(...r.words.map((w) => letters.measure(w, 3, false))) * (r.small ? SMALL.size / TYPE[3].size : 1), level: 3, words: r.words, tight: 1, small: r.small, room: laid.cols[r.to]!.x + colW - laid.cols[r.from]!.x };
  });
  // the first new one of a place answers for those that had no room
  for (const o of outs) {
    if (!o.fresh || !hidden.has(o.fresh.on)) continue;
    o.more = hidden.get(o.fresh.on)!;
    hidden.delete(o.fresh.on);
  }
  return { laid, spots, outs, tops, sunk: sink };
}
export const HEAD_OF = (laid: Laid): number => HEAD * laid.letters.scale;
