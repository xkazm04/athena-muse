// Where everything stands in the sky of the projects (ADR NEXT-sp). Arithmetic only, and no letter is measured: every
// group has a part of the sky, the ones that need the person nearest to her, and its stars stand in it so that no name
// lies over another. All is counted from the side the page is read from; the page turns it round.

import { OVAL } from "../../meeting/stage/camera";
import type { Stand } from "../../her/scene";
import { frameOf } from "../../home/poses";
import { inLetters } from "../../theme/letters";
import type { Group, Item } from "./model";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Star {
  id: string;
  x: number;
  y: number;
  /** How much of it is said here: nothing, its name, or all of it. */
  says: "" | "name" | "all";
  /** Room for its words. */
  w: number;
}
export interface Part {
  /** The group's name, and where that is written. */
  name: string;
  box: Box;
  stars: Star[];
  /** The line from star to star, by their number in `stars`: where it goes on over the words, it rises over them. */
  line: { to: number; over: boolean }[];
  /** Its stars stand closer than their words are high: while the lights say their names, the others say all in one line. */
  tight?: boolean;
}

/** The line she stands on, of the window's height. */
const LINE = 0.872;
/** What she says of all of them stands so far down below the bar, as a share of the window's height. */
const SAID = 0.105;
/** But never less than its two lines and a space need. */
const SAID_PX = 78;
/** She is this many times as high as half of her oval (home/poses.ts). */
const TALL = 2.355;
/** What moves of her takes more: up to the crown, and to her left and her right, of that half. */
const CROWN = 3.05;
const HAIR = 4.1;
const SHOULDER = 2.1;
/** Her world is at least so much wider than high (stage/camera.ts). */
const WIDTH = 1.12;
/** A part of the sky is about so wide, so that a name has its room; more than so many beside each other is a list. */
const PART_PX = 280;
const COLUMNS_MOST = 5;
/** Beside her a part may be narrower than elsewhere, down to this share. */
const NARROW = 0.74;
/** A part leans so far out of its row, of the row's height: nothing in a sky stands in rows. */
const LEAN = 0.16;
const ROWS = 3;

export const edgeOf = (w: number) => Math.max(26, w * 0.05);
export const lineOf = (h: number) => Math.round(h * LINE) + 0.5;
export const topOf = (h: number) => frameOf(h).bar + Math.max(h * SAID, inLetters(SAID_PX));

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type Near = "sky" | "group" | "talk";
/** Half of her oval from each distance; under the whole sky she leaves larger letters their room. */
const herHalf = (near: Near, w: number, h: number, ly: number) => (near === "sky" ? Math.min(h * 0.08, w * 0.055) / inLetters(1) : near === "group" ? Math.min(h * 0.22, w * 0.115) : Math.min((ly - frameOf(h).bar - 30) / CROWN, w * 0.07));

/** How she stands: in the middle under the sky, at the side of a group, and on the road of one project (`ly`, its line).
 *  Her hair flies to the left, so she is at the left whichever way the page is read. */
export function standFor(near: Near, w: number, h: number, ly = lineOf(h)): Stand {
  const ry = herHalf(near, w, h, ly);
  const x = near === "sky" ? w / 2 : near === "group" ? w * 0.18 : edgeOf(w) + ry * 1.1;
  const line = ly / h;
  return {
    line,
    her: {
      eyeX: x / w,
      eyeY: (ly - ry * 1.12) / h,
      zoom: Math.min(h, w / WIDTH) / (ry / OVAL.ry),
      near: Math.min((TALL * ry) / ly, 1.6),
      ringA: 0,
      ringR: 1,
      rel: 0,
      cutA: line - 0.004,
      cutB: line - 0.075,
      field: 1,
      below: 0.35,
      turn: near === "sky" ? 0 : 0.2,
    },
  };
}

/** The parts of the sky, the first one nearest to her. In the rows she reaches into, the room that is free on either side
 *  of her is divided anew, so that no part reaches into another. Her hair flies to the left of the window, which is the
 *  far side where the page is read from the right (`mirror`). */
export function partsFor(n: number, w: number, h: number, mirror = false): Box[] {
  const [edge, top, ly] = [edgeOf(w), topOf(h), lineOf(h)];
  const columns = Math.min(COLUMNS_MOST, Math.max(2, Math.floor((w - 2 * edge) / PART_PX)));
  const wide = (w - 2 * edge) / columns;
  const ry = herHalf("sky", w, h, ly);
  const [before, after, crown] = [w / 2 - ry * (mirror ? SHOULDER : HAIR), w / 2 + ry * (mirror ? HAIR : SHOULDER), ly - ry * CROWN];
  for (let rows = ROWS; ; rows++) {
    const high = (ly - 6 - top) / rows;
    const all: (Box & { far: number })[] = [];
    for (let r = 0; r < rows; r++) {
      const y = top + r * high;
      const free = y + high > crown + high * LEAN ? [[edge, before], [after, w - edge]] : [[edge, w - edge]];
      for (const [from, to] of free as [number, number][]) {
        const parts = Math.min(columns, Math.floor((to - from) / (wide * NARROW)));
        const each = (to - from) / Math.max(1, parts);
        for (let c = 0; c < parts; c++) {
          const x = from + c * each;
          all.push({ x, y: y + (c % 2 ? LEAN : 0) * high, w: each, h: high * (1 - LEAN), far: Math.hypot((x + each / 2 - w / 2) / wide, ((y + high / 2 - crown) / high) * 0.8) });
        }
      }
    }
    if (all.length < n) continue;
    return all
      .sort((a, b) => a.far - b.far || a.x - b.x)
      .slice(0, n)
      .map(({ x, y, w, h }) => ({ x, y, w, h }));
  }
}

/** Always the same number from 0 to 1 for a word. */
export function chance(of: string): number {
  let v = 2166136261;
  for (let i = 0; i < of.length; i++) v = Math.imul(v ^ of.charCodeAt(i), 16777619);
  v = Math.imul(v ^ (v >>> 15), 2246822507);
  return ((v ^ (v >>> 13)) >>> 0) / 4294967296;
}

/** The part of a box its name has, the height of a star with a name, and the least of one that is only light: its name
 *  is said beside it when the group is pointed at. These heights hold letters, so they grow with them. */
const HEAD = 0.27;
const NAMED_PX = 38;
const LIGHT_PX = 24;
/** Where the lights stand from the side of their part, in turn: a line through them is no row. */
const WANDER = [0.05, 0.24, 0.12, 0.31];
/** The words of a star begin so far from its point, and end so far before the next part. */
const WORDS_PX = 24;
const FREE_PX = 8;

/** One group from afar: those that need the person or move have their names, and where none does, the one used last; the
 *  others are only light. Every star has a height of its own, so the names of all of them can be said at once. */
export function farPart(group: Group, box: Box, all = false): Part {
  const room = box.h * (1 - HEAD);
  const speaks = (i: Item) => all || i.life === "waits" || i.life === "moves";
  const loud = group.items.filter(speaks);
  const [high1, high0] = [inLetters(NAMED_PX), inLetters(LIGHT_PX)];
  const least = high1 + (group.items.length - 1) * high0;
  const most = Math.max(1, 1 + Math.floor(Math.max(0, room - least) / (high1 - high0)));
  const named = (loud.length ? loud : group.items).slice(0, loud.length ? most : 1);
  const rest = group.items.filter((i) => !named.includes(i));
  const need = named.length * high1 + rest.length * high0;
  const by = clamp(room / need, 0, 1.25);
  let y = box.y + box.h * HEAD;
  let was = 0;
  const stars = [...named, ...rest].map((i, k): Star => {
    const says = k < named.length;
    const high = (says ? high1 : high0) * by;
    // the first light stands under the star before it, so that its ring does not lie on the words of that one
    const x = k === named.length && k ? was + chance(i.id) * 5 : box.x + 16 + (says ? (k % 2 ? 0.05 : 0) : WANDER[(k - named.length) % WANDER.length]!) * box.w + chance(i.id) * box.w * 0.05;
    was = x;
    y += high;
    return { id: i.id, x, y: y - high / 2, says: says ? "name" : "", w: says ? box.x + box.w - x - WORDS_PX - FREE_PX : 0 };
  });
  return { name: group.name, box, stars, line: stars.map((_, to) => ({ to, over: false })), tight: by < 1 && rest.length > 0 };
}

/** The room a group has when it is near: beside her, from below its name to the line. She is at the left of the window,
 *  so where the page is read from the right it is the near side that is free. */
export function nearBox(w: number, h: number, mirror = false): Box {
  const [edge, top, ly] = [edgeOf(w), topOf(h), lineOf(h)];
  return { x: mirror ? edge : w * 0.36, y: top, w: w - edge - w * 0.36, h: ly - top - 12 };
}
const NEAR_HEAD = 0.13;
/** So high is what is said of a star that waits or moves, and of one that sleeps or is over. */
const ALL_PX = 104;
const LESS_PX = 58;

/** One group from near: all of it is said. What needs the person stands before what sleeps. Where they need more than
 *  there is, `h` of the box says how much. */
export function nearPart(group: Group, box: Box): Part {
  const loud = group.items.filter((i) => i.life === "waits" || i.life === "moves");
  const quiet = group.items.filter((i) => !loud.includes(i));
  const both = loud.length > 0 && quiet.length > 0;
  const head = box.h * NEAR_HEAD;
  const columns: { items: Item[]; x: number; w: number; least: number }[] = both
    ? [
        { items: loud, x: 0, w: 0.6, least: ALL_PX },
        { items: quiet, x: 0.65, w: 0.35, least: LESS_PX },
      ]
    : loud.length
      ? [{ items: loud, x: 0, w: 0.9, least: ALL_PX }]
      : [quiet.slice(0, Math.ceil(quiet.length / 2)), quiet.slice(Math.ceil(quiet.length / 2))].map((items, k) => ({ items, x: k * 0.5, w: 0.48, least: LESS_PX }));
  const need = Math.max(...columns.map((c) => c.items.length * inLetters(c.least)));
  const room = Math.max(box.h - head, need);
  const stars = columns.flatMap(({ items, x, w, ...c }) => {
    const least = inLetters(c.least);
    const step = clamp(room / Math.max(1, items.length), least, least * 1.55);
    const from = head + (room - step * items.length) * 0.3;
    return items.map((i, k): Star => {
      const at = box.x + box.w * x + 22 + (k % 2 ? 0.09 : 0.01) * box.w * w + chance(i.id) * box.w * 0.02;
      return { id: i.id, x: at, y: box.y + from + step * (k + 0.5), says: "all", w: box.x + box.w * (x + w) - at - 30 };
    });
  });
  const first = columns[0]!.items.length;
  // up along the first column, and over to the head of the second
  const line = stars.map((_, k) => (k < first ? { to: first - 1 - k, over: false } : { to: k, over: k === first }));
  return { name: group.name, box: { ...box, h: head + room }, stars, line };
}

/** How bright a star is: the one used today shines, one nobody touched for a year is still there. */
export function lightOf(item: Pick<Item, "used">, now: number): number {
  const days = Math.max(0, (now - item.used) / 86_400_000);
  return clamp(1 - Math.log2(1 + days / 5) * 0.115, 0.36, 1);
}

/** The line as the path of an SVG; `x` turns a place round where the page is read from the right. */
export function pathOf(part: Pick<Part, "stars" | "line">, x: (at: number) => number): string {
  let was: Star | null = null;
  return part.line
    .map(({ to, over }) => {
      const star = part.stars[to]!;
      const from = was;
      was = star;
      const end = `${x(star.x).toFixed(1)} ${star.y.toFixed(1)}`;
      if (!from) return `M${end}`;
      return over ? `Q${x(from.x + (star.x - from.x) * 0.2).toFixed(1)} ${(Math.min(from.y, star.y) - 105).toFixed(1)} ${end}` : `L${end}`;
    })
    .join("");
}
