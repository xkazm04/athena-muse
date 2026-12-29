// Where everything stands in the sky of the projects (ADR NEXT-sp). Arithmetic only, and no letter is measured. All of
// it is counted in the window's own px from its left upper corner, whichever way the page is read; only the places of the
// constellations are turned round, so that the first one is on the side a reader begins at.

import { OVAL } from "../../meeting/stage/camera";
import type { Stand } from "../../her/scene";
import { frameOf } from "../../home/poses";
import { inLetters } from "../../theme/letters";
import { FIELD, FIGURE_NAMES, type FigureName, figureOf, isFigure, meant, type Point, starsIn } from "./figures";
import type { Group, Item } from "./model";
import { crosses, grown, type Piece, type Spot, under } from "./shape";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** What is said beside a star: the corner of its words, how wide they may be, and the side of the star they are on. */
export interface Words extends Box {
  side: "left" | "right" | "under";
}
export interface Star {
  id: string;
  x: number;
  y: number;
  /** Its words, where they stand on the page without being asked for. */
  words: Words | null;
}
export interface Part {
  /** The group's name, and its figure; null for the projects that have no kind yet. */
  name: string;
  figure: FigureName | null;
  /** Its part of the sky, and in it the field the figure is drawn on, turned round its middle by so many degrees. */
  cell: Box;
  box: Box;
  tilt: number;
  /** The middle of its name. */
  title: { x: number; y: number };
  stars: Star[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Always the same number from 0 to 1 for a word. */
export function chance(of: string): number {
  let v = 2166136261;
  for (let i = 0; i < of.length; i++) v = Math.imul(v ^ of.charCodeAt(i), 16777619);
  v = Math.imul(v ^ (v >>> 15), 2246822507);
  return ((v ^ (v >>> 13)) >>> 0) / 4294967296;
}

// ---------- which place and which figure is whose ----------

/** The places of the sky in their order: whose each one is, and the figure drawn there. */
export interface Place {
  name: string;
  figure: FigureName | null;
}
export const isPlaces = (x: unknown): x is Place[] => Array.isArray(x) && x.every((p: Partial<Place> | null) => typeof p?.name === "string" && (p.figure === null || isFigure(p.figure)));

/** The oldest kind first: a kind is as old as the first project in it, which does not change from day to day. */
export const byAge = (groups: readonly Group[]): string[] =>
  [...groups]
    .map((g) => ({ name: g.name, since: Math.min(...g.items.map((i) => i.began)) }))
    .sort((a, b) => Number(!a.name) - Number(!b.name) || a.since - b.since || a.name.localeCompare(b.name))
    .map((g) => g.name);

/** Whoever has a place keeps it, with its figure; a new kind takes the first place whose kind is gone, or the next one. */
export function placesFor(kept: readonly Place[], kinds: readonly string[]): Place[] {
  const out = [...kept];
  const has = new Set(kinds);
  while (out.length && !has.has(out[out.length - 1]!.name)) out.pop();
  const new_ = kinds.filter((k) => !out.some((p) => p.name === k));
  // the figures that are taken, and those a word asks for by itself: these are not given to a name that means nothing
  const drawn = new Set(out.filter((p) => has.has(p.name)).map((p) => p.figure));
  const asked = new Map<string, FigureName>();
  for (const name of new_) {
    const figure = name ? meant(name) : null;
    if (figure && !drawn.has(figure)) {
      drawn.add(figure);
      asked.set(name, figure);
    }
  }
  for (const name of new_) {
    const figure = name ? (asked.get(name) ?? freeFigure(name, drawn)) : null;
    drawn.add(figure);
    const at = out.findIndex((p) => !has.has(p.name));
    if (at < 0) out.push({ name, figure });
    else out[at] = { name, figure };
  }
  return out;
}
/** Always the same figure for a name, or the next one that nobody has. */
function freeFigure(name: string, drawn: ReadonlySet<FigureName | null>): FigureName {
  const n = FIGURE_NAMES.length;
  const first = Math.floor(chance(name) * n);
  for (let i = 0; i < n; i++) if (!drawn.has(FIGURE_NAMES[(first + i) % n]!)) return FIGURE_NAMES[(first + i) % n]!;
  return FIGURE_NAMES[first]!;
}

// ---------- the sky, and she under it ----------

/** The line she stands on, of the window's height. */
const LINE = 0.872;
/** What she says of all of them stands so far down below the bar, as a share of the window's height; and never less than
 *  its two lines and a space need. */
const SAID = 0.085;
const SAID_PX = 74;
/** She is this many times as high as half of her oval (home/poses.ts), and with what moves of her so many. */
const TALL = 2.355;
const CROWN = 3.05;
/** She and her hair, to either side of her middle, of that half: no name lies on her. */
const HAIR = 4.4;
/** Her world is at least so much wider than high (stage/camera.ts). */
const WIDTH = 1.12;

export const edgeOf = (w: number) => Math.max(26, w * 0.05);
export const lineOf = (h: number) => Math.round(h * LINE) + 0.5;
export const topOf = (h: number) => frameOf(h).bar + Math.max(h * SAID, inLetters(SAID_PX));

/** Half of her oval: small under the sky, larger on the road of one project. */
const herHalf = (talks: boolean, w: number, h: number, ly: number) => (talks ? Math.min((ly - frameOf(h).bar - 30) / CROWN, w * 0.07) : Math.min(h * 0.066, w * 0.045) / inLetters(1));

/** How she stands: in the middle under the sky, and at the left on the road of the project that is open (`ly`, its
 *  line). Her hair flies to the left, so she is there whichever way the page is read. */
export function standFor(talks: boolean, w: number, h: number, ly = lineOf(h)): Stand {
  const ry = herHalf(talks, w, h, ly);
  const x = talks ? edgeOf(w) + ry * 1.1 : w / 2;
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
      // the ground of lines she has at Home is no night: under the sky there is none
      field: talks ? 1 : 0,
      below: 0.35,
      turn: talks ? 0.2 : 0,
    },
  };
}
const herBox = (w: number, h: number): Box => {
  const [ly, ry] = [lineOf(h), herHalf(false, w, h, lineOf(h))];
  return { x: w / 2 - ry * HAIR, y: ly - ry * CROWN, w: ry * (HAIR + 2.1), h: ry * CROWN };
};

/** A sky has room for so many constellations: these are its columns and rows. The next one is drawn when it is full, so
 *  the places move that one time and no other. */
const SKIES = [
  [3, 1],
  [4, 2],
  [5, 3],
  [6, 4],
  [8, 4],
  [9, 5],
  [11, 6],
] as const;

/** So much of the window's width is on either side of her in the lowest row, when places are counted. */
const LOWEST = 0.36;

/** The places of a sky for `n` constellations, the first ones where the eye is: the middle, and near to her. There
 *  is none where she stands. */
export interface Cell extends Box {
  /** It belongs to a column that hangs lower. */
  low: boolean;
}
export function cellsFor(n: number, w: number, h: number, mirror = false): Cell[] {
  const [edge, top, ly] = [edgeOf(w) * 0.6, topOf(h), lineOf(h)];
  const her = herBox(w, h);
  for (const [columns, rows] of SKIES) {
    const high = (ly - top) / rows;
    const all: (Cell & { far: number })[] = [];
    for (let r = 0; r < rows; r++) {
      // the lowest row, and with many rows the one over it too, is where she stands
      const last = rows > 1 && top + (r + 1) * high > her.y + high * 0.2;
      const sides = last ? [[edge, her.x], [her.x + her.w, w - edge]] : [[edge, w - edge]];
      const each = last ? Math.max(1, Math.floor((columns - 1) / 2)) : columns;
      for (const [s, [from, to]] of (sides as [number, number][]).entries()) {
        const wide = (to - from) / each;
        for (let c = 0; c < each; c++) {
          const x = from + c * wide;
          // which place comes first is told by its row and column alone: it is the same in every window and with every size of letters
          const aside = last ? (s ? 1 - LOWEST : 0) + ((c + 0.5) / each) * LOWEST : (c + 0.5) / each;
          all.push({ x, y: top + r * high, w: wide, h: high, low: (c + (last ? s : 0)) % 2 === 1, far: Math.round(1e6 * Math.hypot(aside - 0.5, ((r + 0.5) / rows - 0.42) * 0.9)) });
        }
      }
    }
    if (all.length < n && columns < 11) continue;
    return all.sort((a, b) => a.far - b.far || a.x - b.x).map(({ x, y, w: wide, h: high, low }) => ({ x: mirror ? w - x - wide : x, y, w: wide, h: high, low }));
  }
  return [];
}

/** A figure of the middle size is so much of its place. */
const FILLS = { w: 0.7, h: 1.12 };
/** A kind with so many projects or more is drawn so large. In steps: a sky does not stir with every project. */
const SIZES = [
  [10, 1.3],
  [6, 1.06],
  [3, 0.86],
  [0, 0.68],
] as const;
/** Every other column hangs so much of a row lower, and each figure leans so much of its place to one side and is turned
 *  by so many degrees at most: nothing in a sky stands in rows or upright. */
const HANGS = 0.3;
const LEAN = 0.24;
const TILT = 11;
/** So much stays free between two constellations; and those that find no room are drawn so much smaller, and with them those that have fewer projects. */
const BETWEEN_PX = 20;
const LESS = 0.96;
/** Of two that are of one size by their projects, the one with more room is at most so many times as large. */
const ALIKE = 1.2;
/** The name of a constellation, and the space over it. */
const TITLE_PX = 36;

/** Projects without a kind stand loose, spread evenly however many they are, and no line joins them. */
const looseAt = (n: number): Point[] => Array.from({ length: n }, (_, i) => [0.06 + 0.88 * ((0.3 + i * 0.7548776662) % 1), 0.08 + 0.84 * ((0.4 + i * 0.5698402909) % 1)] as const);

/** The projects of a kind in the order they came, so that a star stays where it is when another one comes. */
export const inTime = (items: readonly Item[]): Item[] => [...items].sort((a, b) => a.began - b.began || a.id.localeCompare(b.id));

/** A place of a figure on the page, in its box and turned with it. */
function placeIn(box: Box, tilt: number): (p: Point) => [x: number, y: number] {
  const [cx, cy, a] = [box.x + box.w / 2, box.y + box.h / 2, (tilt * Math.PI) / 180];
  return ([px, py]) => {
    const [x, y] = [(px - 0.5) * box.w, (py - 0.5) * box.h];
    return [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)];
  };
}

/** One constellation in a box: its stars, by the order in which its projects were begun. */
const starsOf = (items: readonly Item[], figure: FigureName | null, box: Box, tilt = 0): Star[] => {
  const at = (figure ? starsIn(figureOf(figure), items.length) : looseAt(items.length)).map(placeIn(box, tilt));
  return inTime(items).map((i, k) => ({ id: i.id, x: at[k]![0], y: at[k]![1], words: null }));
};

/** What a figure is made of on the page: the outline of the thing, and the lines between its joints. */
export function shapeOf({ figure, box, tilt }: Pick<Part, "figure" | "box" | "tilt">): { rings: Spot[][]; lines: Piece[] } {
  // loose stars take the whole of their field
  if (!figure) return { rings: [[[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h], [box.x, box.y]]], lines: [] };
  const { rings, edges, joints } = figureOf(figure);
  const on = placeIn(box, tilt);
  return { rings: rings.map((r) => r.map(on)), lines: edges.map(([a, b]) => [on(joints[a]!), on(joints[b]!)] as const) };
}
/** Where the name of a constellation stands. */
export const titleBox = ({ name, title }: Pick<Part, "name" | "title">): Box => {
  const half = Math.max(name.length, 6) * inLetters(LETTER_PX * 0.68);
  const row = inLetters(ROW_PX);
  return { x: title.x - half, y: title.y - row * 0.7, w: half * 2, h: row * 1.4 };
};

/** Every kind near its place: as large as it has projects, hung and leaned as its place says, and moved only as far as it
 *  must to lie on no other one and not on her. */
function layOut(groups: readonly Group[], places: readonly Place[], w: number, h: number, mirror: boolean): Part[] {
  const cells = cellsFor(places.length, w, h, mirror);
  const [title, gap, her] = [inLetters(TITLE_PX), inLetters(BETWEEN_PX), herBox(w, h)];
  const wall = { x: edgeOf(w) * 0.6, y: topOf(h) + 6, r: w - edgeOf(w) * 0.6, b: lineOf(h) - 8 };
  const there = groups.flatMap((group) => {
    const i = places.findIndex((p) => p.name === group.name);
    const cell = cells[i];
    if (!cell) return [];
    const { figure } = places[i]!;
    const tilt = figure ? (chance(`tilt ${i}`) - 0.5) * 2 * TILT : 0;
    const size = SIZES.find(([n]) => group.items.length >= n)![1];
    const wide = Math.min(cell.w * FILLS.w, ((cell.h * FILLS.h - title) * FIELD.w) / FIELD.h) * size;
    const lean = (v: string) => (chance(`${v} ${i}`) - 0.5) * LEAN;
    const middle = [cell.x + cell.w * (0.5 + lean("x") * (mirror ? -1 : 1)), cell.y + cell.h * (0.5 + lean("y") + (cell.low ? HANGS : -HANGS) / 2)] as const;
    // what it takes of the sky round its middle when it is one px wide: the thing as it is turned
    const one = { x: 0, y: 0, w: 1, h: FIELD.h / FIELD.w };
    const spots = figure ? [...figureOf(figure).joints, ...figureOf(figure).rings.flat()].map(placeIn(one, tilt)) : [[0, 0], [1, one.h]] as const;
    const [xs, ys] = [spots.map((p) => p[0]), spots.map((p) => p[1])];
    const takes = { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
    return [{ group, figure, tilt, size, wide, middle, takes, half: titleBox({ name: group.name, title: { x: 0, y: 0 } }).w / 2 }];
  });
  let rooms: Box[] = [];
  const wides = there.map((x) => x.wide);
  for (let tries = 0; tries < 60; tries++) {
    rooms = there.map(({ takes, middle, half }, i) => {
      const is = wides[i]!;
      const [rw, rh] = [Math.max((takes.r - takes.l) * is, half * 2) + gap, (takes.b - takes.t) * is + title + gap];
      return { x: middle[0] - rw / 2, y: middle[1] - rh / 2, w: rw, h: rh };
    });
    const tight = settle(rooms, wall, her);
    if (!tight.size) break;
    for (const i of tight) wides[i]! *= LESS;
    // and none is larger than one that has more projects
    there.forEach((x, i) => (wides[i] = Math.min(wides[i]!, ...there.flatMap((y, k) => (y.size > x.size ? [wides[k]!] : y.size === x.size ? [wides[k]! * ALIKE] : [])))));
  }
  return there.map(({ group, figure, tilt, takes }, i): Part => {
    const room = rooms[i]!;
    const wide = wides[i]!;
    const x = room.x + room.w / 2 - ((takes.l + takes.r) / 2) * wide;
    const y = room.y + gap / 2 - takes.t * wide;
    const box = { x, y, w: wide, h: (wide * FIELD.h) / FIELD.w };
    return { name: group.name, figure, cell: room, box, tilt, title: { x: room.x + room.w / 2, y: room.y + room.h - gap / 2 - title * 0.38 }, stars: starsOf(group.items, figure, box, tilt) };
  });
}

/** Moves boxes that lie on each other apart, each as little as it must, inside the walls and off her. Those that
 *  still lie on another one in the end have no room. */
function settle(boxes: Box[], wall: { x: number; y: number; r: number; b: number }, her: Box): Set<number> {
  const tight = new Set<number>();
  for (let turn = 0; turn < 160; turn++) {
    tight.clear();
    const part = (i: number, b: Box, k?: number) => {
      const a = boxes[i]!;
      const [dx, dy] = [Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)];
      if (dx <= 0.5 || dy <= 0.5) return;
      tight.add(i);
      if (k !== undefined) tight.add(k);
      const [along, far] = dx < dy ? (["x", dx] as const) : (["y", dy] as const);
      const side = a[along] + (along === "x" ? a.w : a.h) / 2 < b[along] + (along === "x" ? b.w : b.h) / 2 ? -1 : 1;
      a[along] += side * far * (k === undefined ? 1 : 0.5);
      if (k !== undefined) b[along] -= side * far * 0.5;
    };
    for (let i = 0; i < boxes.length; i++) for (let k = i + 1; k < boxes.length; k++) part(i, boxes[k]!, k);
    for (const [i, a] of boxes.entries()) {
      part(i, her);
      a.x = clamp(a.x, wall.x, Math.max(wall.x, wall.r - a.w));
      a.y = clamp(a.y, wall.y, Math.max(wall.y, wall.b - a.h));
    }
    if (!tight.size) break;
  }
  return tight;
}

/** The whole sky. `says` are the projects whose names have a place on it, the one that chooses its place first with the
 *  smallest number; null for a name that is not said. While they are `asked` for, a name may lie on a figure. */
export function skyOf(groups: readonly Group[], places: readonly Place[], w: number, h: number, mirror: boolean, says: (item: Item) => number | null, asked = false): Part[] {
  const parts = layOut(groups, places, w, h, mirror);
  const named = new Map(
    groups.flatMap((g) =>
      g.items.flatMap((item) => {
        const first = says(item);
        return first === null ? [] : [[item.id, { item, first }] as const];
      }),
    ),
  );
  sayWords(parts, named, w, h, asked);
  return parts;
}

// ---------- what is said beside the stars ----------

/** A letter of a name, and of what stands in brackets behind it, is about so wide; a line of words so high. */
const LETTER_PX = 7.7;
const MARK_PX = 6;
const ROW_PX = 20;
/** From a star to its words; and the most they take. */
const OFF_PX = 20;
const NAME_PX = 262;

/** About as wide is a line that is said only when it is asked for. */
export const lineWide = (text: string): number => inLetters(text.length * 7.2);
export const nameWide = (item: Pick<Item, "name" | "mark">): number => Math.min(inLetters(NAME_PX), inLetters(item.name.length * LETTER_PX + (item.mark ? item.mark.length * MARK_PX + 5 : 0)));

const over = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** So far a name stays from another figure and from the name of another kind: further than from its own star, or it would
 *  seem to belong there. And so far from the lines of its own. */
const APART_PX = 23;
const CLEAR_PX = 4;
/** Close to another star, one asks whose a name is. */
const CLOSE = 30;
/** What a figure in the way costs a name that is asked for. */
const LIES = 200;

/** The names that stand on the sky, each beside its star where it lies on nothing: no star, no other name, no figure and
 *  no line of its own one, no constellation's name, not her. Where no side of the star is free, the star is silent
 *  until it is pointed at: its light says that it waits. */
function sayWords(parts: readonly Part[], named: ReadonlyMap<string, { item: Item; first: number }>, w: number, h: number, asked: boolean): void {
  const [row, off, apart] = [inLetters(ROW_PX), inLetters(OFF_PX), inLetters(APART_PX)];
  const things = parts.map((part) => ({ part, ...shapeOf(part), title: titleBox(part) }));
  const taken: Box[] = [herBox(w, h)];
  const stars = parts.flatMap((p) => p.stars);
  const wall = { x: 14, y: topOf(h), w: w - 28, h: lineOf(h) - topOf(h) - 4 };
  const wants = parts.flatMap((part) => part.stars.flatMap((star) => (named.has(star.id) ? [{ part, star, ...named.get(star.id)! }] : [])));
  for (const { part, star, item } of wants.sort((a, b) => a.first - b.first || a.star.y - b.star.y)) {
    const wide = nameWide(item);
    let best: { cost: number; words: Words } | null = null;
    for (const [n, [side, dy, back]] of SIDES.entries()) {
      const x = side === "right" ? star.x + off : side === "left" ? star.x - off - wide : star.x - wide * back;
      const words: Words = { side, x, y: star.y - row / 2 + dy * row, w: wide, h: row };
      if (words.x < wall.x || words.x + wide > wall.x + wall.w || words.y < wall.y || words.y + row > wall.y + wall.h) continue;
      const near = (px: number, high: number) => stars.filter((s) => s !== star && s.x > words.x - px && s.x < words.x + wide + px && Math.abs(s.y - words.y - row / 2) < row * high).length;
      if (near(12, 0.85) || taken.some((b) => over(words, b) > 0)) continue;
      if (things.some((x) => over(grown(words, apart * 0.6), x.title) > 0)) continue;
      const lies = things.some((x) => (x.part === part ? (!!part.figure && under(x.rings, words)) || x.lines.some((l) => crosses(l, grown(words, CLEAR_PX))) : under(x.rings, grown(words, apart)) || x.lines.some((l) => crosses(l, grown(words, apart)))));
      if (lies && !asked) continue;
      const cost = n + near(30, 1.4) * CLOSE + (lies ? LIES : 0);
      if (!best || cost < best.cost) best = { cost, words };
    }
    if (!best) continue;
    star.words = best.words;
    taken.push(best.words);
  }
}
/** Where words may stand beside a star, the best first: how far down of their own height, and over or under it so much of
 *  them before it. */
const SIDES: readonly (readonly [Words["side"], number, number])[] = [
  ["right", 0, 0],
  ["left", 0, 0],
  ["right", -0.3, 0],
  ["right", 0.3, 0],
  ["left", -0.3, 0],
  ["left", 0.3, 0],
  ["right", -0.6, 0],
  ["right", 0.6, 0],
  ["left", -0.6, 0],
  ["left", 0.6, 0],
  ["under", -1.35, 0.5],
  ["under", 1.35, 0.5],
  ["right", -1.2, 0],
  ["right", 1.2, 0],
  ["left", -1.2, 0],
  ["left", 1.2, 0],
  ["under", -1.35, 0.1],
  ["under", -1.35, 0.9],
  ["under", 1.35, 0.1],
  ["under", 1.35, 0.9],
];

// ---------- one constellation from near ----------

/** What is said of a star from near, by how much room it has: all of it, one line under its name, or its name. */
export type Says = "all" | "line" | "name";
export interface NearPart extends Part {
  /** How much is said of those that need the person or move, and of the others. */
  loud: Says;
  quiet: Says;
}
const HIGH: Record<Says, number> = { all: 78, line: 52, name: 27 };
/** From the most that can be said to the least. */
const SAYS: readonly (readonly [Says, Says])[] = [
  ["all", "all"],
  ["all", "line"],
  ["line", "line"],
  ["line", "name"],
  ["name", "name"],
];
const isLoud = (i: Item) => i.life === "waits" || i.life === "moves";
/** The figure has this much of the window's width, and the words of its stars stand on either side of it. */
const MIDDLE = 0.36;
const ASIDE_PX = 46;

/** One constellation over the whole window: the figure in the middle, and beside it, at the height of its star as nearly
 *  as can be, what there is to say of each. None is left out: with many, less is said of each. */
export function nearOf(group: Group, part: Part, w: number, h: number): NearPart {
  const [edge, top, ly] = [edgeOf(w), topOf(h) + 8, lineOf(h)];
  const bottom = herBox(w, h).y - 4;
  const title = inLetters(TITLE_PX) * 1.5;
  const wide = Math.min(w * MIDDLE, ((bottom - top - title) * FIELD.w) / FIELD.h);
  const high = (wide * FIELD.h) / FIELD.w;
  const box = { x: (w - wide) / 2, y: top + title + (bottom - top - title - high) / 2, w: wide, h: high };
  const items = new Map(group.items.map((i) => [i.id, i]));
  const stars = starsOf(group.items, part.figure, box);
  // the left half of the stars speaks to the left, the other one to the right
  const across = [...stars].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = Math.ceil(across.length / 2);
  const sides = [across.slice(0, half), across.slice(half)];
  const room = ly - 14 - top;
  const need = ([loud, quiet]: readonly [Says, Says]) => Math.max(...sides.map((s) => s.reduce((all, x) => all + inLetters(HIGH[isLoud(items.get(x.id)!) ? loud : quiet]), 0)));
  const [loud, quiet] = SAYS.find((s) => need(s) <= room) ?? SAYS[SAYS.length - 1]!;
  const aside = box.x - ASIDE_PX - edge;
  for (const [k, side] of sides.entries()) {
    side.sort((a, b) => a.y - b.y);
    const highs = side.map((s) => inLetters(HIGH[isLoud(items.get(s.id)!) ? loud : quiet]));
    const ys = spread(side.map((s) => s.y), highs, top, ly - 14);
    side.forEach((s, i) => {
      s.words = { side: k ? "right" : "left", x: k ? w - edge - aside : edge, y: ys[i]! - highs[i]! / 2, w: aside, h: highs[i]! };
    });
  }
  return { ...part, tilt: 0, cell: { x: 0, y: top, w, h: ly - top }, box, title: { x: w / 2, y: top + title * 0.45 }, stars, loud, quiet };
}

/** The middles of rows of these heights, in their order, each as near as can be to where it wants to be. */
export function spread(wants: readonly number[], highs: readonly number[], from: number, to: number): number[] {
  // rows that press against each other become one block, which stands where its rows want it on average
  const blocks: { at: number; h: number; n: number }[] = [];
  const place = (b: { at: number; h: number }) => clamp(b.at, from, Math.max(from, to - b.h));
  wants.forEach((y, i) => {
    let block = { at: y - highs[i]! / 2, h: highs[i]!, n: 1 };
    for (let was = blocks[blocks.length - 1]; was && place(was) + was.h > place(block); was = blocks[blocks.length - 1]) {
      blocks.pop();
      block = { at: (was.at * was.n + (block.at - was.h) * block.n) / (was.n + block.n), h: was.h + block.h, n: was.n + block.n };
    }
    blocks.push(block);
  });
  let i = 0;
  return blocks.flatMap((b) => {
    let y = place(b);
    return Array.from({ length: b.n }, () => {
      const at = y + highs[i]! / 2;
      y += highs[i++]!;
      return at;
    });
  });
}

/** How bright a star is: the one used today shines, one nobody touched for a year is still there. */
export function lightOf(item: Pick<Item, "used">, now: number): number {
  const days = Math.max(0, (now - item.used) / 86_400_000);
  return clamp(1 - Math.log2(1 + days / 5) * 0.115, 0.36, 1);
}

// ---------- the ground of the sky ----------

/** The faint stars nobody has a project in, from the furthest to the nearest: how many there are in a million px, how
 *  large and how bright they are, and how much of them lies in the milky way. The first are its dust. */
const DEPTHS = [
  { many: 5600, px: 0.9, light: 0.34, milk: 0.92 },
  { many: 900, px: 1.1, light: 0.55, milk: 0.35 },
  { many: 260, px: 1.6, light: 0.7, milk: 0.3 },
  { many: 44, px: 2.4, light: 0.85, milk: 0 },
] as const;
/** The milky way goes over the window from its lower left to its upper right corner and is so wide, of its height; in it
 *  the dark cloud every eye finds there, and its bright places. */
const MILK = 0.2;
const CLOUD = 0.022;
/** Her words over the sky reach so far across the window. */
const SPOKEN = 0.46;

export interface Ground {
  px: number;
  light: number;
  /** Points, as an SVG path of lines without a length. */
  path: string;
}
/** Always the same stars for a window. */
export function groundOf(w: number, h: number): Ground[] {
  return DEPTHS.map(({ many, px, light, milk }, depth) => {
    const next = dice(depth + 1);
    const n = Math.round((many * w * h) / 1e6);
    let path = "";
    for (let i = 0; i < n; i++) {
      const a = next();
      let y = next();
      if (next() < milk) {
        const off = (next() + next() + next() - 1.5) * MILK * (1 + 0.35 * Math.sin(a * 7 + 1));
        const cloud = 0.03 * Math.sin(a * 9) - 0.012;
        if (Math.abs(off - cloud) < CLOUD * (1 + Math.sin(a * 23)) || next() > 0.62 + 0.38 * Math.sin(a * 13 + off * 20)) continue;
        y = 0.94 - a * 0.88 + off;
      }
      // the larger ones are not where she speaks: one of them in a line of words is a speck on a letter
      if (px > 1.5 && a < SPOKEN && y * h > frameOf(h).bar && y * h < topOf(h)) continue;
      path += `M${(a * w).toFixed(1)} ${(y * h).toFixed(1)}h0`;
    }
    return { px, light, path };
  });
}
/** Always the same row of numbers from 0 to 1. */
function dice(seed: number): () => number {
  let v = seed * 2654435769;
  return () => {
    v = (v + 1831565813) | 0;
    let x = Math.imul(v ^ (v >>> 15), v | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
