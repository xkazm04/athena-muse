// Where everything stands in the sky of the projects (ADR 0197). Arithmetic only. All of it is counted in the
// window's own px from its left upper corner, whichever way the page is read; only the order of the places is turned
// round, so that the first one is on the side a reader begins at. There is one sky: a constellation from near, and the
// one star a talk is about, are the same places seen through another camera.

import { OVAL } from "../../meeting/stage/camera";
import type { Stand } from "../../her/scene";
import { frameOf } from "../../home/poses";
import { inLetters } from "../../theme/letters";
import { FIELD, FIGURE_NAMES, type FigureName, figureOf, isFigure, meant, type Point, starsIn } from "./figures";
import type { Group, Item } from "./model";
import { crosses, grown, type Piece, piecesOf, type Spot, within } from "./shape";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** What is said beside a star: its box, the side of the star it is on, and in how many rows it stands. */
export interface Words extends Box {
  side: "left" | "right" | "over" | "under";
  rows: 1 | 2;
  /** It stands apart from its star, and a thin line leads to it from there. */
  lead: readonly [x: number, y: number] | null;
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
  /** How far from a star its road goes round it, in px; 0 where the stars stand too close for one. */
  ring: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Always the same number from 0 to 1 for a word. */
export function chance(of: string): number {
  let v = 2166136261;
  for (let i = 0; i < of.length; i++) v = Math.imul(v ^ of.charCodeAt(i), 16777619);
  v = Math.imul(v ^ (v >>> 15), 2246822507);
  return ((v ^ (v >>> 13)) >>> 0) / 4294967296;
}

// ---------- the camera ----------

/** How the sky is seen: its place `[x, y]` is drawn at `[a·x + c·y + e, b·x + d·y + f]`, as a canvas writes it. */
export type Cam = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
/** The whole sky, as it lies in the window. */
export const WHOLE: Cam = [1, 0, 0, 1, 0, 0];
export const through = (m: Cam, x: number, y: number): [x: number, y: number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const zoomOf = (m: Cam): number => Math.hypot(m[0], m[1]);
export const rollOf = (m: Cam): number => Math.atan2(m[1], m[0]);

/** The place `[x, y]` of the sky at `[sx, sy]` of the window, so many times as large and turned by `roll`, in radians. */
export function camAt(x: number, y: number, sx: number, sy: number, zoom: number, roll = 0): Cam {
  const [a, b] = [zoom * Math.cos(roll), zoom * Math.sin(roll)];
  return [a, b, -b, a, sx - (a * x - b * y), sy - (b * x + a * y)];
}
/** A box of the sky that leans by `tilt` degrees, upright in a box of the window. */
export const camTo = (from: Box, tilt: number, to: Box): Cam => camAt(from.x + from.w / 2, from.y + from.h / 2, to.x + to.w / 2, to.y + to.h / 2, to.w / from.w, (-tilt * Math.PI) / 180);
/** Between two ways of seeing. Every place goes in a straight line, as a mark of the page does that is moved from the one
 *  to the other: the stars and their names stay together on the way. */
export const mix = (a: Cam, b: Cam, t: number): Cam => [0, 1, 2, 3, 4, 5].map((i) => a[i]! + (b[i]! - a[i]!) * t) as unknown as Cam;
/** A camera seen from a depth: what is far goes less far. */
export const deep = (m: Cam, depth: number): Cam => mix(WHOLE, m, depth);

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

// ---------- the horizon, and she on it ----------

/** The horizon she stands on, of the window's height. */
const LINE = 0.872;
/** The sky begins so far under the bar. */
const TOP_PX = 8;
/** She is this many times as high as half of her oval (home/poses.ts), and with what moves of her so many. */
const TALL = 2.355;
const CROWN = 3.05;
/** Her hair flies so far to the left of her middle, and her shoulder is so far to the right, of that half. */
const HAIR = 3.45;
const SHOULDER = 1.35;
/** Her world is at least so much wider than high (stage/camera.ts). */
const WIDTH = 1.12;
/** What she says stands beside her on the horizon, in two rows: so high at least, and of the window's height; so wide at
 *  most, and of its width. */
const SAID = { px: 64, of: 0.088, wide: 0.47, most: 700 };
/** What can be done to all of them stands in the upper corner the page ends at, about so large. */
const TOOLS = { w: 430, h: 78 };

export const edgeOf = (w: number) => Math.max(26, w * 0.05);
export const lineOf = (h: number) => Math.round(h * LINE) + 0.5;
export const topOf = (h: number) => frameOf(h).bar + TOP_PX;

/** Half of her oval: small under the sky, larger on the road of one project. */
const herHalf = (talks: boolean, w: number, h: number, ly: number) => (talks ? Math.min((ly - frameOf(h).bar - 30) / CROWN, w * 0.07) : Math.min(h * 0.066, w * 0.045) / inLetters(1));
/** Her middle under the sky, from the window's left: all of her hair is there. */
const herAt = (w: number, h: number) => herHalf(false, w, h, lineOf(h)) * HAIR + 10;

/** How she stands: at the left end of the horizon under the sky, and larger on the road of the project that is open
 *  (`ly`, its line). Her hair flies to the left, so she is there whichever way the page is read. */
export function standFor(talks: boolean, w: number, h: number, ly = lineOf(h)): Stand {
  const ry = herHalf(talks, w, h, ly);
  const x = talks ? edgeOf(w) + ry * 1.1 : herAt(w, h);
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
      // the ground of lines she has at Home is no night: here there is none
      field: 0,
      below: 0.35,
      turn: talks ? 0.2 : 0,
    },
  };
}
export const herBox = (w: number, h: number): Box => {
  const [ly, ry, x] = [lineOf(h), herHalf(false, w, h, lineOf(h)), herAt(w, h)];
  return { x: 0, y: ly - ry * (TALL + 0.2), w: x + ry * SHOULDER, h: ry * (TALL + 0.2) };
};
/** Where her two rows stand: beside her, their foot on the horizon. */
export const saidBox = (w: number, h: number): Box => {
  const [ly, her] = [lineOf(h), herBox(w, h)];
  const high = Math.max(inLetters(SAID.px), h * SAID.of);
  const x = her.x + her.w + 10;
  return { x, y: ly - high, w: Math.min(w * SAID.wide, inLetters(SAID.most), w - x - edgeOf(w)), h: high };
};
const toolsBox = (w: number, h: number, mirror: boolean): Box => {
  const wide = Math.min(inLetters(TOOLS.w), w * 0.4);
  return { x: mirror ? edgeOf(w) : w - edgeOf(w) - wide, y: frameOf(h).bar, w: wide, h: inLetters(TOOLS.h) };
};
/** Where nothing of the sky may lie: on her, on her words, on what can be done to all of them. */
export const keptFree = (w: number, h: number, mirror: boolean): Box[] => [herBox(w, h), saidBox(w, h), toolsBox(w, h, mirror)];

// ---------- the places ----------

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

/** The places of a sky for `n` constellations, the first ones where the eye is: the middle. A column over her words ends
 *  above them, so its rows are lower than its neighbour's: no row of the sky goes across the window. */
export interface Cell extends Box {
  /** It belongs to a column that hangs lower. */
  low: boolean;
}
export function cellsFor(n: number, w: number, h: number, mirror = false): Cell[] {
  const [edge, top, ly] = [edgeOf(w) * 0.6, topOf(h), lineOf(h)];
  const said = saidBox(w, h);
  for (const [columns, rows] of SKIES) {
    if (columns * rows < n && columns < 11) continue;
    const wide = (w - edge * 2) / columns;
    const all: (Cell & { far: number })[] = [];
    for (let c = 0; c < columns; c++) {
      const x = edge + c * wide;
      // more than half of it stands over what she says
      const over = rows > 1 && x + wide / 2 < said.x + said.w;
      const high = ((over ? said.y - 6 : ly) - top) / rows;
      // which place comes first is told by its row and column alone: it is the same in every window and with every size of letters
      const aside = mirror ? 1 - (c + 0.5) / columns : (c + 0.5) / columns;
      for (let r = 0; r < rows; r++) all.push({ x, y: top + r * high, w: wide, h: high, low: c % 2 === 1, far: Math.round(1e6 * Math.hypot(aside - 0.5, ((r + 0.5) / rows - 0.42) * 0.9)) });
    }
    return all.sort((a, b) => a.far - b.far || (mirror ? b.x - a.x : a.x - b.x)).map(({ x, y, w: cw, h: high, low }) => ({ x, y, w: cw, h: high, low }));
  }
  return [];
}

/** A figure of the middle size is so much of its place. */
const FILLS = { w: 0.7, h: 1.12 };
/** A kind with so many projects or more is drawn so large. In steps: a sky does not stir with every project. */
const SIZES = [
  [10, 1.5],
  [6, 1.08],
  [3, 0.84],
  [0, 0.64],
] as const;
/** Every other column hangs so much of a row lower, and each figure leans so much of its place to one side and is turned
 *  by so many degrees at most: nothing in a sky stands in rows or upright. */
const HANGS = 0.3;
const LEAN = 0.24;
const TILT = 13;
/** So much stays free between two constellations; and those that find no room are drawn so much smaller, and with them those that have fewer projects. */
const BETWEEN_PX = 18;
const LESS = 0.96;
/** Of two that are of one size by their projects, the one with more room is at most so many times as large. */
const ALIKE = 1.2;
/** Over the name of a constellation so much is free. */
const TITLE_PX = 9;
/** The road of a project goes round its star so far from it at most; where stars stand closer than they need, less far;
 *  and under so far there is none from afar. */
const RING = { px: 9.5, of: 0.42, least: 5.5, near: 21, nearLeast: 9 };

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

/** How far the nearest two of these stand from each other. */
function closest(stars: readonly Pick<Star, "x" | "y">[]): number {
  let least = Infinity;
  for (const [i, a] of stars.entries()) for (const b of stars.slice(i + 1)) least = Math.min(least, Math.hypot(a.x - b.x, a.y - b.y));
  return least;
}
/** How far the roads go round the stars of one constellation: as far as they may without lying on each other. */
const ringOf = (stars: readonly Pick<Star, "x" | "y">[], most: number, least: number): number => {
  const r = Math.min(most, closest(stars) * RING.of);
  return r < least ? 0 : r;
};

/** What a figure is made of on the page: the outline of the thing, and the lines between its joints. */
export function shapeOf({ figure, box, tilt }: Pick<Part, "figure" | "box" | "tilt">): { rings: Spot[][]; lines: Piece[] } {
  // loose stars take the whole of their field
  if (!figure) return { rings: [[[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h], [box.x, box.y]]], lines: [] };
  const { rings, edges, joints } = figureOf(figure);
  const on = placeIn(box, tilt);
  return { rings: rings.map((r) => r.map(on)), lines: edges.map(([a, b]) => [on(joints[a]!), on(joints[b]!)] as const) };
}

/** How wide words are on the sky, in px: a kind's name, a project's name, and what stands in brackets behind it; and how
 *  high a row of each is. */
export interface Wide {
  kind(name: string): number;
  name(name: string): number;
  mark(mark: string): number;
  rows: { kind: number; name: number; mark: number };
}
/** A letter of a name, and of what stands in brackets behind it, is about so wide; a row of each so high. */
const LETTER_PX = 7.9;
const MARK_PX = 6;
const KIND_PX = 9.2;
const ROWS_PX = { kind: 23, name: 19.5, mark: 15 };
/** Where no letter can be measured, they are counted. */
export const COUNTED: Wide = {
  kind: (name) => inLetters(Math.max(name.length, 4) * KIND_PX),
  name: (name) => inLetters(name.length * LETTER_PX),
  mark: (mark) => inLetters(mark.length * MARK_PX),
  get rows() {
    const by = inLetters(1);
    return { kind: ROWS_PX.kind * by, name: ROWS_PX.name * by, mark: ROWS_PX.mark * by };
  },
};

/** About as wide is a line that is said only when it is asked for, and a name with what stands behind it (Paths). */
export const lineWide = (text: string): number => inLetters(text.length * 7.2);
export const nameWide = (item: Pick<Item, "name" | "mark">): number => Math.min(inLetters(262), inLetters(item.name.length * 7.7 + (item.mark ? item.mark.length * MARK_PX + 5 : 0)));

/** Where the name of a constellation stands. */
export const titleBox = ({ name, title }: Pick<Part, "name" | "title">, wide: Wide = COUNTED): Box => {
  const half = wide.kind(name) / 2 + 8;
  const high = wide.rows.kind + 6;
  return { x: title.x - half, y: title.y - high / 2, w: half * 2, h: high };
};

/** Every kind near its place: as large as it has projects, hung and leaned as its place says, and moved only as far as it
 *  must to lie on no other one, not on her and not on what she says. */
function layOut(groups: readonly Group[], places: readonly Place[], w: number, h: number, mirror: boolean, wide: Wide, less = 1): Part[] {
  const cells = cellsFor(places.length, w, h, mirror);
  const [title, gap] = [wide.rows.kind + TITLE_PX, inLetters(BETWEEN_PX)];
  const wall = { x: edgeOf(w) * 0.6, y: topOf(h) + 4, r: w - edgeOf(w) * 0.6, b: lineOf(h) - 8 };
  const there = groups.flatMap((group) => {
    const i = places.findIndex((p) => p.name === group.name);
    const cell = cells[i];
    if (!cell) return [];
    const { figure } = places[i]!;
    const tilt = figure ? (chance(`tilt ${i}`) - 0.5) * 2 * TILT : 0;
    const size = SIZES.find(([n]) => group.items.length >= n)![1];
    const across = Math.min(cell.w * FILLS.w, ((cell.h * FILLS.h - title) * FIELD.w) / FIELD.h) * size * less;
    const lean = (v: string) => (chance(`${v} ${i}`) - 0.5) * LEAN;
    const middle = [cell.x + cell.w * (0.5 + lean("x") * (mirror ? -1 : 1)), cell.y + cell.h * (0.5 + lean("y") + (cell.low ? HANGS : -HANGS) / 2)] as const;
    // what it takes of the sky round its middle when it is one px wide: the thing as it is turned
    const one = { x: 0, y: 0, w: 1, h: FIELD.h / FIELD.w };
    const spots = figure ? [...figureOf(figure).joints, ...figureOf(figure).rings.flat()].map(placeIn(one, tilt)) : [[0, 0], [1, one.h]] as const;
    const [xs, ys] = [spots.map((p) => p[0]), spots.map((p) => p[1])];
    const takes = { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
    return [{ group, figure, tilt, size, across, middle, takes, half: titleBox({ name: group.name, title: { x: 0, y: 0 } }, wide).w / 2 }];
  });
  let rooms: Box[] = [];
  const wides = there.map((x) => x.across);
  const free = keptFree(w, h, mirror);
  for (let tries = 0; tries < 60; tries++) {
    rooms = there.map(({ takes, middle, half }, i) => {
      const is = wides[i]!;
      const [rw, rh] = [Math.max((takes.r - takes.l) * is, half * 2) + gap, (takes.b - takes.t) * is + title + gap];
      return { x: middle[0] - rw / 2, y: middle[1] - rh / 2, w: rw, h: rh };
    });
    const tight = settle(rooms, wall, free);
    if (!tight.size) break;
    for (const i of tight) wides[i]! *= LESS;
    // and none is larger than one that has more projects
    there.forEach((x, i) => (wides[i] = Math.min(wides[i]!, ...there.flatMap((y, k) => (y.size > x.size ? [wides[k]!] : y.size === x.size ? [wides[k]! * ALIKE] : [])))));
  }
  return there.map(({ group, figure, tilt, takes }, i): Part => {
    const room = rooms[i]!;
    const across = wides[i]!;
    const x = room.x + room.w / 2 - ((takes.l + takes.r) / 2) * across;
    const y = room.y + gap / 2 - takes.t * across;
    const box = { x, y, w: across, h: (across * FIELD.h) / FIELD.w };
    const stars = starsOf(group.items, figure, box, tilt);
    return { name: group.name, figure, cell: room, box, tilt, title: { x: room.x + room.w / 2, y: room.y + room.h - gap / 2 - (wide.rows.kind + 6) / 2 }, stars, ring: ringOf(stars, RING.px, RING.least) };
  });
}

/** Moves boxes that lie on each other apart, each as little as it must, inside the walls and off what is kept free.
 *  Those that still lie on another one in the end have no room. */
function settle(boxes: Box[], wall: { x: number; y: number; r: number; b: number }, free: readonly Box[]): Set<number> {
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
      for (const b of free) part(i, b);
      a.x = clamp(a.x, wall.x, Math.max(wall.x, wall.r - a.w));
      a.y = clamp(a.y, wall.y, Math.max(wall.y, wall.b - a.h));
    }
    if (!tight.size) break;
  }
  return tight;
}

/** The whole sky. `says` are the projects whose names have a place on it, the one that chooses its place first with the
 *  smallest number; null for a name that is not said. Where one finds no place, they choose again with that one first:
 *  the one that matters most has the best place only as long as nobody goes without. And where the window is too small
 *  for all of them even so, the figures are drawn a little smaller until every name stands: what waits for the person is
 *  said, whatever the size. */
export function skyOf(groups: readonly Group[], places: readonly Place[], w: number, h: number, mirror: boolean, says: (item: Item) => number | null, wide: Wide = COUNTED): Part[] {
  let best: { parts: Part[]; got: Map<Star, Words>; missed: number } | null = null;
  for (let less = roomy(w, h), smaller = 0; smaller <= SMALLER.times && (!best || best.missed); less *= SMALLER.by, smaller++) {
    const parts = layOut(groups, places, w, h, mirror, wide, less);
    let wants = groups
      .flatMap((g) => {
        const part = parts.find((p) => p.name === g.name);
        return g.items.flatMap((item) => {
          const first = says(item);
          const star = part?.stars.find((s) => s.id === item.id);
          return first === null || !part || !star ? [] : [{ part, star, item, first }];
        });
      })
      .sort((a, b) => a.first - b.first || a.star.y - b.star.y);
    if (!wants.length) return parts;
    for (let turn = 0; turn < AGAIN; turn++) {
      const said = wordsIn(parts, w, h, mirror, wide);
      const got = new Map<Star, Words>();
      const missed: typeof wants = [];
      for (const want of wants) {
        const words = said.keep(said.beside(want.part, want.star, want.item));
        if (words) got.set(want.star, words);
        else missed.push(want);
      }
      if (!best || missed.length < best.missed) best = { parts, got, missed: missed.length };
      if (!missed.length) break;
      wants = [...missed, ...wants.filter((x) => !missed.includes(x))];
    }
  }
  for (const [star, words] of best?.got ?? []) star.words = words;
  return best?.parts ?? [];
}
/** So often the names choose their places in one sky; and so often the figures are drawn smaller for them, each time by
 *  so much. */
const AGAIN = 3;
const SMALLER = { times: 6, by: 0.92 };
/** A sky of this many px, counted in letters of the standard size, has room for the figures as they are; a smaller one,
 *  or one with larger letters, draws them smaller from the start, but never under so much: the names need the room
 *  between them. It goes by the window and the letters alone, so nothing stirs when a project begins to wait. */
const ROOMY = { px: 900_000, least: 0.72 };
const roomy = (w: number, h: number) => clamp(Math.sqrt((w * (lineOf(h) - topOf(h))) / inLetters(1) ** 2 / ROOMY.px) * 1.08, ROOMY.least, 1);

// ---------- what is said beside the stars ----------

/** A name is at most so wide in one row; one that is wider, or has something in brackets, may stand in two. */
const NAME_PX = 250;
/** From a star, or from its road, to its words; between two names; and round a constellation's name. */
const OFF_PX = 7;
const APART_PX = 5;
/** Words that find no place beside their star stand so far from it, at the end of a thin line. */
const LEADS = [18, 30, 44, 60, 80, 104, 132, 164] as const;
/** What it costs a name to stand somewhere: in two rows, on a line of its own figure, on another figure or its lines,
 *  close to a star, and a px of the way to it. */
const COSTS = { rows: 2.5, own: 5, other: 16, theirs: 14, close: 3, far: 0.07, further: 0.2, lead: 3, behind: 5 };

/** The rows a name can stand in. */
export interface Fit {
  w: number;
  h: number;
  rows: 1 | 2;
}
export function fitsOf(item: Pick<Item, "name" | "mark" | "costs">, wide: Wide = COUNTED): Fit[] {
  const small = [item.mark, item.costs].filter(Boolean).join(" ");
  const [by, rows] = [inLetters(1), wide.rows];
  const [name, mark, row, most] = [wide.name(item.name), small ? wide.mark(small) : 0, rows.name, NAME_PX * by];
  const one: Fit = { w: Math.min(most + mark, name + (mark ? mark + 6 : 0)), h: row, rows: 1 };
  // in two rows what stands in brackets goes under the name; a long name without any is broken in its middle
  if (mark) return [one, { w: Math.min(most, Math.max(name, mark)), h: row + rows.mark, rows: 2 }];
  return item.name.includes(" ") && name > 130 * by ? [one, { w: Math.min(most, name * 0.62 + 14 * by), h: row * 2, rows: 2 }] : [one];
}

const over = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Who gives the names their places: `beside` finds the best one a name can have, `keep` lets no later name have it. */
export interface Said {
  beside(part: Part, star: Star, item: Pick<Item, "name" | "mark">, how?: { leads?: boolean; rows?: boolean }): Words | null;
  keep(words: Words | null): Words | null;
  /** A place for a name that is asked for at this moment, whatever stands there: beside its star, on a side with room,
   *  and off the kinds' names where that can be. */
  anyway(part: Part, star: Star, item: Pick<Item, "name" | "mark">): Words;
}

/** The names that stand on the sky, each beside its star where it lies on nothing: no star and no road round one, no
 *  other name, no constellation's name, not her and not her words. A line of a figure may go behind a name, which
 *  costs it; where no place beside the star is free, the name stands a little apart and a thin line leads to it. */
export function wordsIn(parts: readonly Part[], w: number, h: number, mirror: boolean, wide: Wide = COUNTED): Said {
  const by = inLetters(1);
  const [off, apart] = [OFF_PX * by, APART_PX * by];
  // each figure once: its lines, the edge of the thing piece by piece, and the box all of it lies in
  const things = parts.map((part) => {
    const { rings, lines } = shapeOf(part);
    const edge = rings.flatMap(piecesOf);
    const spots = [...rings.flat(), ...lines.flat()];
    const [xs, ys] = [spots.map((p) => p[0]), spots.map((p) => p[1])];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { part, rings, lines, edge, room: { x: x - 4, y: y - 4, w: Math.max(...xs) - x + 8, h: Math.max(...ys) - y + 8 }, field: grown(part.box, -part.box.w * 0.08) };
  });
  // what stands there already keeps its place: her, the kinds' names, and the names that were given theirs before
  const titles = new Map(parts.map((p) => [p, grown(titleBox(p, wide), apart)] as const));
  const taken: Box[] = [...keptFree(w, h, mirror), ...titles.values(), ...parts.flatMap((p) => p.stars.flatMap((s) => (s.words ? [grown(s.words, apart)] : [])))];
  const discs = parts.flatMap((p) => p.stars.map((s) => ({ s, r: Math.max(p.ring + 2.5, 7) })));
  const wall = { x: 12, y: topOf(h) + 2, r: w - 12, b: lineOf(h) - 6 };
  const first = mirror ? "left" : "right";

  return {
    keep(words) {
      if (words) taken.push(grown(words, apart));
      return words;
    },
    anyway(part, star, item) {
      const fit = fitsOf(item, wide)[0]!;
      const r = Math.max(part.ring, 6) + off;
      const at = (side: Words["side"], x: number, y: number): Words => ({ side, x, y, w: fit.w, h: fit.h, rows: 1, lead: null });
      const all = [at(first, first === "right" ? star.x + r : star.x - r - fit.w, star.y - fit.h / 2), at(first === "right" ? "left" : "right", first === "right" ? star.x - r - fit.w : star.x + r, star.y - fit.h / 2), at("under", star.x - fit.w / 2, star.y + r), at("over", star.x - fit.w / 2, star.y - r - fit.h)];
      const inside = all.filter((b) => b.x >= wall.x && b.x + b.w <= wall.r && b.y >= wall.y && b.y + b.h <= wall.b);
      return inside.find((b) => ![...titles.values()].some((name) => over(b, name))) ?? inside[0] ?? all[0]!;
    },
    beside(part, star, item, { leads = true, rows = true } = {}) {
      const r = Math.max(part.ring, 6) + off;
      let best: { cost: number; words: Words } | null = null;
      const tries = (fit: Fit, side: Words["side"], x: number, y: number, cost: number, lead: Words["lead"] = null) => {
        const words: Words = { side, x, y, w: fit.w, h: fit.h, rows: fit.rows, lead };
        if (best && cost >= best.cost) return;
        if (x < wall.x || x + fit.w > wall.r || y < wall.y || y + fit.h > wall.b) return;
        if (taken.some((b) => over(words, b))) return;
        // no star under it, and none so near that one would ask whose name it is
        let near = 0;
        for (const { s, r: disc } of discs) {
          if (s === star) continue;
          const [dx, dy] = [Math.max(x - s.x, 0, s.x - x - fit.w), Math.max(y - s.y, 0, s.y - y - fit.h)];
          const d = Math.hypot(dx, dy);
          if (d < disc) return;
          if (d < disc + 12) near++;
        }
        let is = cost + near * COSTS.close;
        const lies = grown(words, 2);
        for (const thing of things) {
          if (is >= (best?.cost ?? Infinity)) return;
          if (!over(lies, thing.room)) continue;
          const own = thing.part === part;
          let lines = 0;
          for (const l of thing.lines) if (crosses(l, lies)) lines++;
          is += lines * (own ? COSTS.own : COSTS.other);
          if (own) continue;
          if (thing.part.figure && (thing.edge.some((l) => crosses(l, lies)) || thing.rings.some((r) => within(r, [x + fit.w / 2, y + fit.h / 2])))) is += COSTS.other;
          // in the field of another figure one would take it for one of that kind
          if (over(lies, thing.field)) is += COSTS.theirs;
        }
        // the line to it goes through no other name; behind the name of its own kind it may, where it is not drawn
        if (lead) {
          const line = [[star.x, star.y], lead] as const;
          const own = titles.get(part);
          if (taken.some((b) => b !== own && crosses(line, b))) return;
          if (own && crosses(line, own)) is += COSTS.behind;
        }
        if (!best || is < best.cost) best = { cost: is, words };
      };
      const fits = fitsOf(item, wide);
      for (const fit of rows ? fits : fits.slice(0, 1)) {
        const base = fit.rows === 2 ? COSTS.rows : 0;
        for (const [n, dy] of [0, -0.34, 0.34, -0.68, 0.68].entries()) {
          for (const side of ["right", "left"] as const) tries(fit, side, side === "right" ? star.x + r : star.x - r - fit.w, star.y - fit.h / 2 + dy * fit.h, base + n * 0.6 + (side === first ? 0 : 0.3));
        }
        for (const [n, dx] of [0.5, 0.2, 0.8].entries()) {
          tries(fit, "under", star.x - fit.w * dx, star.y + r - 2, base + 1.4 + n * 0.7);
          tries(fit, "over", star.x - fit.w * dx, star.y - r + 2 - fit.h, base + 1.8 + n * 0.7);
        }
        if (!leads) continue;
        for (const far of LEADS) {
          const d = far * by + r;
          for (let k = 0; k < 24; k++) {
            const a = ((k + 0.5) * Math.PI) / 12;
            const [ax, ay] = [star.x + d * Math.cos(a), star.y + d * Math.sin(a)];
            // a long way to a name costs more than a short one, and more with every px after the third of them
            const cost = base + COSTS.lead + d * COSTS.far + Math.max(0, far - LEADS[3]) * COSTS.further;
            if (Math.abs(Math.cos(a)) > 0.55) tries(fit, Math.cos(a) > 0 ? "right" : "left", Math.cos(a) > 0 ? ax + 4 : ax - 4 - fit.w, ay - fit.h / 2, cost, [ax, ay]);
            else tries(fit, Math.sin(a) > 0 ? "under" : "over", ax - fit.w / 2, Math.sin(a) > 0 ? ay + 2 : ay - 2 - fit.h, cost, [ax, ay]);
          }
        }
      }
      return (best as { words: Words } | null)?.words ?? null;
    },
  };
}

// ---------- one constellation from near ----------

/** What is said of a star from near, by how much room it has: all of it, one line under its name, or its name. */
export type Says = "all" | "line" | "name";
export interface NearPart extends Part {
  /** How much is said of those that need the person or move, and of the others. */
  loud: Says;
  quiet: Says;
  /** How the sky is seen from here. */
  cam: Cam;
}
const HIGH: Record<Says, number> = { all: 76, line: 52, name: 28 };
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

/** One constellation over the whole window: the camera goes to it until its figure stands upright in the middle, and
 *  beside it, at the height of its star as nearly as can be, is what there is to say of each. None is left out: with many,
 *  less is said of each. The words on her side end above her. */
export function nearOf(group: Group, part: Part, w: number, h: number, mirror = false): NearPart {
  const [edge, top, ly] = [edgeOf(w), topOf(h) + 10, lineOf(h)];
  const [her, said] = [herBox(w, h), saidBox(w, h)];
  const foot = said.y - 14;
  const across = Math.min(w * MIDDLE, ((foot - top - 16) * FIELD.w) / FIELD.h);
  const high = (across * FIELD.h) / FIELD.w;
  const box = { x: (w - across) / 2, y: top + 8 + (foot - top - 16 - high) / 2, w: across, h: high };
  const cam = camTo(part.box, part.tilt, box);
  const items = new Map(group.items.map((i) => [i.id, i]));
  const stars = part.stars.map((s): Star => {
    const [x, y] = through(cam, s.x, s.y);
    return { id: s.id, x, y, words: null };
  });
  // the words on the left end above her, those on the right at the horizon: each side has as many stars as it has room for
  const rooms = [her.y - 10 - top, ly - 14 - top] as const;
  // and on the side where the page has what can be done to all of them, they begin under that
  const tools = toolsBox(w, h, mirror);
  const tops = [mirror ? tools.y + tools.h + 6 : top, mirror ? top : tools.y + tools.h + 6] as const;
  const across_ = [...stars].sort((a, b) => a.x - b.x || a.y - b.y);
  const room = (k: number) => top + rooms[k]! - tops[k]!;
  const left = Math.round((across_.length * room(0)) / (room(0) + room(1)));
  const sides = [across_.slice(0, left), across_.slice(left)];
  const need = ([loud, quiet]: readonly [Says, Says]) => sides.every((s, k) => s.reduce((all, x) => all + inLetters(HIGH[isLoud(items.get(x.id)!) ? loud : quiet]), 0) <= room(k));
  const [loud, quiet] = SAYS.find(need) ?? SAYS[SAYS.length - 1]!;
  const aside = box.x - ASIDE_PX - edge;
  for (const [k, side] of sides.entries()) {
    side.sort((a, b) => a.y - b.y);
    const highs = side.map((s) => inLetters(HIGH[isLoud(items.get(s.id)!) ? loud : quiet]));
    const ys = spread(side.map((s) => s.y), highs, tops[k]!, top + rooms[k]!);
    side.forEach((s, i) => {
      s.words = { side: k ? "right" : "left", x: k ? w - edge - aside : edge, y: ys[i]! - highs[i]! / 2, w: aside, h: highs[i]!, rows: 1, lead: null };
    });
  }
  return { ...part, tilt: 0, cell: { x: 0, y: top, w, h: ly - top }, box, title: { x: w / 2, y: top }, stars, ring: Math.max(ringOf(stars, RING.near, 0), Math.min(RING.nearLeast, closest(stars) * 0.48)), loud, quiet, cam };
}

/** How the sky is seen while one project is talked about: its star stands where its road has the place that is now, its
 *  figure upright as from near, and so many times nearer than that. */
const DEEPER = 1.7;
export const talkCam = (near: Cam, star: Pick<Star, "x" | "y">, to: readonly [x: number, y: number]): Cam => camAt(star.x, star.y, to[0], to[1], zoomOf(near) * DEEPER, rollOf(near));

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

// ---------- how a star looks ----------

/** How bright a star is: the one used today shines, one nobody touched for a year is still there. */
export function lightOf(item: Pick<Item, "used">, now: number): number {
  const days = Math.max(0, (now - item.used) / 86_400_000);
  return clamp(1 - Math.log2(1 + days / 5) * 0.115, 0.36, 1);
}
/** A star that was used within a week has rays. */
const THIS_WEEK = lightOf({ used: 0 }, 7 * 86_400_000);

/** What a star tells without a word. Its light is how lately it was used, its rays that it moved this week, eight of them
 *  and amber that it waits for the person; round it goes its road, as far as it is walked. */
export interface Look {
  /** Whose it is to do: the person's, hers, or nobody's any more. */
  tone: "you" | "hers" | "over";
  /** From 0 to 1. */
  light: number;
  /** Half of its middle, in px from afar. */
  core: number;
  rays: 0 | 4 | 8;
  /** Its road: how many steps, how many of them done, and which one is now (-1: none). No steps: she has read no road
   *  there, and none is drawn. */
  steps: number;
  done: number;
  now: number;
  /** She works there at this moment. */
  going: boolean;
  /** What it cost this month against its limit (money.ts); none where nothing was billed and there is no limit. */
  money?: Money | null;
}
/** How much of its limit is gone, from 0 to 1; null without a limit. `near`: it asks to be looked at. */
export interface Money {
  share: number | null;
  near: boolean;
}
export function lookOf(item: Pick<Item, "life" | "used" | "steps" | "done" | "now" | "going">, now: number): Look {
  const light = lightOf(item, now);
  const road = { steps: item.steps.length, done: item.done, now: item.now, going: item.going };
  if (item.life === "waits") return { tone: "you", light: 1, core: 4.3, rays: 8, ...road };
  if (item.life === "over") return { tone: "over", light: 0.42, core: 1.7, rays: 0, ...road };
  if (item.life === "asleep") return { tone: "hers", light: Math.min(light, 0.5) * 0.8, core: 1.5, rays: 0, ...road };
  return { tone: "hers", light, core: 1.9 + 2 * light, rays: light >= THIS_WEEK || item.going ? 4 : 0, ...road };
}

// ---------- the ground of the sky ----------

/** The faint stars nobody has a project in, from the furthest to the nearest: how many there are in a million px, how
 *  large and how bright they are, how much of them lies in the milky way, and how far they go with the camera. The first
 *  are its dust. */
const DEPTHS = [
  { many: 5600, px: 0.9, light: 0.34, milk: 0.92, depth: 0.07 },
  { many: 900, px: 1.1, light: 0.55, milk: 0.35, depth: 0.13 },
  { many: 260, px: 1.6, light: 0.7, milk: 0.3, depth: 0.24 },
  { many: 44, px: 2.4, light: 0.85, milk: 0, depth: 0.4 },
] as const;
/** The milky way goes over the window from its lower left to its upper right corner and is so wide, of its height; in it
 *  the dark cloud every eye finds there, and its bright places. */
const MILK = 0.2;
const CLOUD = 0.022;
/** The ground reaches so far beyond the window on every side, of its size: the camera turns and goes aside. */
export const BEYOND = 0.16;

export interface Ground {
  px: number;
  light: number;
  depth: number;
  /** Its stars, x and y of each in turn. Thrown when they are asked for: the dust is many, and is not needed at once. */
  readonly at: number[];
}
/** Always the same stars for a window: the last window's are kept, so they are not thrown again for every visit. */
let thrown: { w: number; h: number; ground: Ground[] } | null = null;
export function groundOf(w: number, h: number): Ground[] {
  if (thrown?.w !== w || thrown.h !== h) thrown = { w, h, ground: throwGround(w, h) };
  return thrown.ground;
}
function throwGround(w: number, h: number): Ground[] {
  return DEPTHS.map((how, i) => {
    let at: number[] | null = null;
    return {
      px: how.px,
      light: how.light,
      depth: how.depth,
      get at() {
        return (at ??= throwDepth(how, i, w, h));
      },
    };
  });
}
function throwDepth({ many, milk }: (typeof DEPTHS)[number], i: number, w: number, h: number): number[] {
  const next = dice(i + 1);
  const n = Math.round((many * w * h * (1 + BEYOND * 2) ** 2) / 1e6);
  const at: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = next() * (1 + BEYOND * 2) - BEYOND;
    let y = next() * (1 + BEYOND * 2) - BEYOND;
    if (next() < milk) {
      const off = (next() + next() + next() - 1.5) * MILK * (1 + 0.35 * Math.sin(a * 7 + 1));
      const cloud = 0.03 * Math.sin(a * 9) - 0.012;
      if (Math.abs(off - cloud) < CLOUD * (1 + Math.sin(a * 23)) || next() > 0.62 + 0.38 * Math.sin(a * 13 + off * 20)) continue;
      y = 0.94 - a * 0.88 + off;
    }
    at.push(Math.round(a * w * 10) / 10, Math.round(y * h * 10) / 10);
  }
  return at;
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
