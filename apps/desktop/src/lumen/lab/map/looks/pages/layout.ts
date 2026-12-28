// Where everything stands on the wall: one grid of columns under all of it. A page is a whole number of columns wide, and
// so is what stands on it. Inside a page what rests on a thing stands under it: under a headline in the columns its rule
// spans, under anything else in a run, one step in. Pure.

import { around, grow } from "../../../../canvas/camera";
import type { Box, Size } from "../../../../canvas/types";
import type { AreaPlace, Arrangement, Steps } from "../../look";
import type { Sizes } from "../../measure";
import type { Scene } from "../../scene";

/** The width of a column's words, and from one column to the next. */
export const CARD = 300;
export const LEAF = 284;
export const COL = 356;
/** From the top of a card to the middle of its first line. */
export const FIRST = 23;
/** Between two pages; and from a page's edge to what stands on it. */
export const WALL = 28;
export const EDGE = 10;
export const HEADLINE = 2 * COL - (COL - CARD);
/** One step in under what a thing rests on, and under a headline, whose rule says most of it. */
const STEP = 12;
export const NOTCH = 8;
/** How far to the right a card may reach in its last column, and its words still stand on the page. */
const REACH = CARD + 26;
/** Between two that rest on the same, under a headline's rule, and between two that rest on nothing here. */
const GAP = 22;
const RULE = 32;
const APART = 42;
/** What a page keeps free over its first line for its name, and under its last one. */
const TOP = 132;
const FOOT = 28;
/** With more than these resting on it a thing may have them beside it in columns. */
const MANY = 3;
/** A name longer than this takes a page of three columns. */
const LONG = 16;
/** The design's name over all of it, as a part of the wall's height or width: so it and the sentence beside it are as large on
 *  the screen in every design, and the sentence can be read at 1280x720. */
const mastOf = (w: number, low: number) => Math.ceil(Math.max(0.145 * low, 0.066 * w) / 90) * 90;
/** What of it its words take; the rest is the room under them. */
const MAST = 0.89;
export const STEPS: Steps = { gap: GAP, into: STEP, level: GAP, beside: COL - CARD, below: TOP, apart: WALL };
/** How many ways to go on are kept while the best one is looked for. */
const KEPT = 48;
/** The steps heights are weighed in while things find their place: on a page, and pages on the wall. */
const LINE = 40;
const BLOCK = 200;
/** Columns of a page. */
const LEAST = 2;
const MOST = 8;

interface Put extends Size {
  boxes: [string, Box][];
}
interface Way<T> {
  /** Columns it takes. */
  k: number;
  h: number;
  what: T;
}
interface Placed<T> {
  col: number;
  y: number;
  way: Way<T>;
}
interface Laid<T> {
  line: number[];
  lost: number;
  put: Placed<T>[];
}

const top = (line: readonly number[], from: number, k: number) => {
  let y = 0;
  for (let i = from; i < from + k; i++) y = Math.max(y, line[i]!);
  return y;
};

/** Lays things in their order into columns, each at the height the ones before it left, so that as little as possible stays
 *  empty and the columns end together. Chosen by heights in steps of `about` px: a line more in one card is no reason to
 *  set the whole page anew. */
function lay<T>(items: readonly (readonly Way<T>[])[], cols: number, gap: number, about: number): Laid<T> {
  let all: Laid<T>[] = [{ line: new Array<number>(cols).fill(0), lost: 0, put: [] }];
  const cost = (l: Laid<T>) => {
    const high = Math.max(...l.line);
    // squared: two columns half empty are better than one that is empty
    let uneven = 0;
    for (const y of l.line) uneven += (high - y) ** 2;
    return l.lost + (0.7 * uneven) / Math.max(1, high) + 0.4 * high;
  };
  for (const ways of items) {
    const next: { l: Laid<T>; c: number }[] = [];
    for (const l of all)
      for (const way of ways) {
        const h = Math.max(1, Math.round((way.h + gap) / about)) * about;
        for (let col = 0; col + way.k <= cols; col++) {
          const y = top(l.line, col, way.k);
          let lost = l.lost;
          const line = l.line.slice();
          for (let i = col; i < col + way.k; i++) {
            lost += y - line[i]!;
            line[i] = y + h;
          }
          const to = { line, lost, put: [...l.put, { col, y, way }] };
          next.push({ l: to, c: cost(to) });
        }
      }
    next.sort((a, b) => a.c - b.c);
    all = next.slice(0, KEPT).map((n) => n.l);
  }
  // the same places with the real heights
  const line = new Array<number>(cols).fill(0);
  let lost = 0;
  const put = all[0]!.put.map(({ col, way }) => {
    const y = top(line, col, way.k);
    for (let i = col; i < col + way.k; i++) {
      lost += y - line[i]!;
      line[i] = y + way.h + gap;
    }
    return { col, y, way };
  });
  return { line, lost, put };
}

const moved = (boxes: readonly [string, Box][], dx: number, dy: number): [string, Box][] => boxes.map(([id, b]) => [id, { ...b, x: b.x + dx, y: b.y + dy }]);
const high = (boxes: readonly [string, Box][]) => Math.max(0, ...boxes.map(([, b]) => b.y + b.h));

function pageOf(scene: Scene, sizes: Sizes) {
  const known = new Map<string, Put | null>();
  const under = (id: string) => scene.hangs.get(id) ?? [];
  const firsts = new Set(scene.areas.flatMap((a) => (under(a.id).length === 1 ? under(a.id) : [])));
  const wide = (id: string) => scene.things.get(id)!.tier === 0;
  /** A thing with all that rests on it, in `k` columns; null when it cannot stand in so few. */
  const put = (id: string, k: number): Put | null => {
    const key = `${id}:${k}`;
    let is = known.get(key);
    if (is === undefined) {
      is = make(id, k);
      if (is && Math.max(...is.boxes.map(([, b]) => b.x + b.w)) > (k - 1) * COL + REACH) is = null;
      known.set(key, is);
    }
    return is;
  };
  /** Where all of a page rests on one thing that is no headline, or a run would step in too far, what rests on it stands
   *  beside it instead of under it. */
  const beside = (own: [string, Box], rest: readonly string[], k: number, h: number): Put | null => {
    if (rest.length < k - 1 || !(firsts.has(own[0]) || rest.length > MANY || rest.some((c) => under(c).some((d) => under(d).length)))) return null;
    const ways = rest.map((c) => waysOf(c, 1));
    if (ways.some((w) => !w.length)) return null;
    const l = lay(ways, k - 1, GAP, LINE);
    if (l.line.some((y) => !y)) return null;
    const boxes = [own, ...l.put.flatMap(({ col, y, way }) => moved(way.what.boxes, (col + 1) * COL, y))];
    return { boxes, w: k * COL, h: Math.max(h, high(boxes)) };
  };
  const make = (id: string, k: number): Put | null => {
    const { w, h } = sizes.get(id)!;
    const own: [string, Box] = [id, { x: 0, y: 0, w, h }];
    const rest = under(id);
    if (!wide(id)) {
      if (k > 1) return beside(own, rest, k, h);
      const boxes = [own];
      let y = h + GAP;
      for (const child of rest) {
        const b = put(child, 1);
        if (!b) return null;
        boxes.push(...moved(b.boxes, STEP, y));
        y += b.h + GAP;
      }
      return { boxes, w: COL, h: high(boxes) };
    }
    if (k < 2 || (k > 2 && rest.length < 2)) return null;
    if (!rest.length) return { boxes: [own], w: 2 * COL, h };
    const ways = rest.map((c) => waysOf(c, k));
    if (ways.some((w) => !w.length)) return null;
    const l = lay(ways, k, GAP, LINE);
    // a rule over a column with nothing under it says something that is not so
    if (k > 2 && l.line.some((y) => !y)) return null;
    const boxes = [own, ...l.put.flatMap(({ col, y, way }) => moved(way.what.boxes, NOTCH + col * COL, h + RULE + y))];
    return { boxes, w: k * COL, h: high(boxes) };
  };
  const waysOf = (id: string, most: number): Way<Put>[] => {
    const out: Way<Put>[] = [];
    for (let k = 1; k <= most; k++) {
      const what = put(id, k);
      if (what) out.push({ k, h: what.h, what });
    }
    return out;
  };
  /** A page of so many columns; `gaps`: though one of them stays empty. */
  return (area: string, cols: number, gaps = false): Put | null => {
    const ways = under(area).map((id) => waysOf(id, cols));
    if (ways.some((w) => !w.length)) return null;
    const l = lay(ways, cols, APART, LINE);
    if (!gaps && l.line.some((y) => !y)) return null;
    const boxes = l.put.flatMap(({ col, y, way }) => moved(way.what.boxes, col * COL, y));
    return { boxes, w: cols * COL, h: high(boxes) };
  };
}

interface Strip {
  k: number;
  /** The first page in it and the one after its last. */
  from: number;
  to: number;
}

/** The pages in their order, in strips that stand side by side: all of a strip are equally wide. Chosen so that no strip is higher
 *  than it must be and then so that they end together. A page that grows moves only what is under it in its strip. */
function stripsOf(high: (page: number, k: number) => number, pages: number, cols: number): Strip[] | null {
  type State = { most: number; sum: number; strips: Strip[] };
  const about = (h: number) => Math.round(h / BLOCK) * BLOCK;
  const tall = (from: number, to: number, k: number) => {
    let h = 0;
    for (let i = from; i < to; i++) h += high(i, k) + WALL;
    return about(h);
  };
  const best: (State | null)[][] = Array.from({ length: pages + 1 }, () => new Array<State | null>(cols + 1).fill(null));
  best[0]![0] = { most: 0, sum: 0, strips: [] };
  for (let from = 0; from < pages; from++)
    for (let c = 0; c < cols; c++) {
      const was = best[from]![c];
      if (!was) continue;
      for (let to = from + 1; to <= pages; to++)
        for (let k = LEAST; k <= MOST && c + k <= cols; k++) {
          const h = tall(from, to, k);
          if (h === Infinity) continue;
          const now = { most: Math.max(was.most, h), sum: was.sum + (h / 1000) ** 2 * k, strips: [...was.strips, { k, from, to }] };
          const there = best[to]![c + k];
          if (!there || now.most < there.most || (now.most === there.most && now.sum < there.sum)) best[to]![c + k] = now;
        }
    }
  return best[pages]![cols]?.strips ?? null;
}

export function arrange(scene: Scene, sizes: Sizes): Arrangement {
  const page = pageOf(scene, sizes);
  const made = scene.areas.map((a) => {
    const all = Array.from({ length: MOST + 1 }, (_, k) => (k < LEAST + Number(a.name.length > LONG) ? null : page(a.id, k)));
    return all.some(Boolean) ? all : all.map((_, k) => (k < LEAST ? null : page(a.id, k, true)));
  });
  const high = (i: number, k: number) => (made[i]![k] ? made[i]![k]!.h + TOP + FOOT : Infinity);
  let best: { strips: Strip[]; n: number; low: number; c: number } | null = null;
  for (let n = 4; n <= 20; n++) {
    const strips = stripsOf(high, scene.areas.length, n);
    if (!strips) continue;
    const tall = strips.map((s) => made.slice(s.from, s.to).reduce((h, _, i) => h + high(s.from + i, s.k) + WALL, -WALL));
    const low = Math.max(0, ...tall);
    const empty = strips.reduce((sum, s, i) => sum + s.k * (low - tall[i]!), 0) / Math.max(1, n * low);
    // as large as a window of 1440x900 and one of 1280x720 let it be (without their margins), and as full as it can be
    const [w, h] = [n * COL, low + mastOf(n * COL, low)];
    const c = (Math.max(w / 1344, h / 804) + 0.6 * Math.max(w / 1184, h / 624)) * (1 + 0.6 * empty);
    if (!best || c < best.c) best = { strips, n, low, c };
  }
  const { strips, n, low } = best ?? { strips: [], n: 8, low: 0 };
  const mast = mastOf(n * COL, low);
  const heart = { x: 0, y: 0, w: n * COL - WALL, h: MAST * mast };
  const boxes = new Map<string, Box>();
  const areas = new Map<string, AreaPlace>();
  let left = 0;
  for (const { k, from, to } of strips) {
    let y = mast;
    for (let i = from; i < to; i++) {
      const a = scene.areas[i]!;
      const h = high(i, k);
      // the last page of a strip reaches down to where all of them end
      const box = { x: left, y, w: k * COL - WALL, h: i === to - 1 ? mast + low - y : h };
      for (const [id, b] of made[i]![k]!.boxes) boxes.set(id, { ...b, x: b.x + box.x + EDGE, y: b.y + y + TOP });
      areas.set(a.id, { box, head: { x: box.x + EDGE, y }, side: 0 });
      y += h + WALL;
    }
    left += k * COL;
  }
  // an idea that belongs to no area stands under all of it
  let x = EDGE;
  for (const t of scene.things.values())
    if (!boxes.has(t.id)) {
      const s = sizes.get(t.id)!;
      boxes.set(t.id, { x, y: mast + low + APART + WALL, w: s.w, h: s.h });
      x += COL * Math.ceil(s.w / COL);
    }
  return { boxes, areas, heart, bounds: grow(around([heart, ...[...areas.values()].map((a) => a.box), ...boxes.values()]), 24) };
}
