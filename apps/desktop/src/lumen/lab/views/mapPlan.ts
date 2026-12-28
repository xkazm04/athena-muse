// Where everything on the map stands, as pure arithmetic: the ring in the middle, a stack of branches on each side of
// it over the whole height, and others over and under it. A branch over the middle grows up, one under it down, one
// alone at a side both ways, and its words always run away from the middle. mapCrown.ts sets the words of each.

import { ASKED, NONE_MEANT, WEIGHTS, asksFor, crownOf, halves, lettersOf, limbSize, lineOf, linesIn, mustOf, needs, settle, slotsOf, step, tailOfLimb, textLineOf, textSize, WRITES, writtenOf, type Crown, type Hand, type Ink, type Meant, type Row, type Rows, type Show, type Stands } from "./mapCrown";
import { around, rootOf, turned, type Homes } from "./mapRing";
import { ASK, type Limb, type Scene, type Tier } from "./mapScene";

export interface P {
  x: number;
  y: number;
}
export interface Box extends P {
  w: number;
  h: number;
}

/** Words at a place. `x` is their inner edge, the one toward the middle; they run from there to `dir`. */
export interface Place extends P {
  dir: 1 | -1;
  /** The width they may take, and what they take. */
  w: number;
  wide: number;
  h: number;
  size: number;
  /** Where its strand ends. */
  end: P;
  /** It is being written, and has only this height: the rest of it is moved on in its field. */
  cut?: boolean;
}

export interface TwigPlace extends Place {
  id: string;
  limb: string;
  tier: Tier;
  /** What it is seen to hang on, and how many steps from the branch. */
  up: string | null;
  depth: number;
  /** Its text is read under its name. */
  open: boolean;
  bud: boolean;
  /** The way the branch runs there. */
  way: "up" | "down" | "side";
}

/** How a branch grows from its hub: up, down, both ways, or outwards under its own name. */
export type Kind = "up" | "down" | "both" | "side";

export interface LimbPlace {
  id: string;
  kind: Kind;
  dir: 1 | -1;
  cell: Box;
  /** Where its strands come together. */
  hub: P;
  /** How much it leans outwards, in px for each px along it. */
  lean: number;
  /** The height its strands run along from the ring to the hub, where they turn; null for one straight over or under
   *  the ring. */
  lane: number | null;
  name: Place;
  /** Its name line by line, so that no line of it breaks anew when what is said beside it changes. */
  lines: readonly string[];
  /** Its own text under its name. */
  text: Place | null;
  /** In the order they stand from the hub outwards; on a branch that goes both ways first those under it. */
  twigs: TwigPlace[];
  groups: (Place & { name: string })[];
  /** What is folded, and where that is said. */
  hidden: string[];
  more: Place | null;
  /** The first of the upper half, on a branch that goes both ways. */
  split: string | null;
  /** Its rows, as they are kept. */
  stands: Stands;
}

/** How the branches on one side of the middle share its height, in px: between which heights those between the first
 *  and the last stand, and where. */
export interface Side {
  ids: readonly string[];
  from: number;
  to: number;
  inner: readonly { y: number; h: number }[];
}
export type Sides = Partial<Record<"1" | "-1", Side>>;

export interface Lens extends P {
  rx: number;
  ry: number;
}

/** How many branches stand over the middle, on the right, under the middle, and on the left. */
export type Shape = readonly [top: number, right: number, bottom: number, left: number];

export interface Plan {
  width: number;
  height: number;
  /** The letters of an ordinary name, in px. */
  size: number;
  lens: Lens;
  shape: Shape;
  /** The branches clockwise, from the first over the middle on, and the places that others left. */
  order: string[];
  limbs: LimbPlace[];
  /** How wide each branch's column is, as part of the whole, in the same order. */
  cols: readonly number[];
  sides: Sides;
  /** How much was folded, the heavier the more, when this way was last weighed against others. */
  loss: number;
}

/** With the rows where `shown` had what an answer would bring: what comes of it comes there. */
export function withPlaces(stood: Stood, shown: Stood | null): Stood {
  if (!shown) return stood;
  const stands = Object.fromEntries(
    Object.entries(stood.stands).map(([id, s]) => {
      const there = shown.stands[id];
      const more = (own: Stands["down"], those: Stands["down"] = []) => [...own.filter((x) => !x.names), ...those.filter((x) => x.names)];
      return [id, there && there.kind === s.kind ? { ...s, down: more(s.down, there.down), up: more(s.up, there.up) } : s];
    }),
  );
  return { ...stood, stands };
}

/** Px of the largest ordinary letters: past them a map reads like a poster; and from far, where it may. */
const LARGEST = 15.5;
const POSTER = 19;
const SMALL = 12;
/** Px from the ring to the words over it, and from a branch's hub to its words: on a full laptop's height. */
const CLEAR = 28;
export const TURN = 24;
const GAP = 16;
/** Between two branches one over the other. */
const PASS = 20;
/** Px between two strands of a branch, and the most they take together. */
const PITCH = 1.25;
const TRUNK = 15;
export const pitch = (strands: number): number => Math.min(PITCH, TRUNK / Math.max(1, strands - 1));
/** Px between the end of a strand and the word it leads to: a mark stands there. */
export const GUT = 7;
/** Px of a branch that opens like a hand, beside its name and its words: up to the name, and from there to the words. */
const FAN = 36;
const HAND = 4 + 10 + 10 + FAN;
/** The least a thought that is being written has for its lines beside a name, in letters' heights. */
const THOUGHT = 11;

// ---------- the places around the middle ----------

type RowName = "top" | "right" | "bottom" | "left";
interface Cell {
  row: RowName;
  dir: 1 | -1;
  x: number;
  w: number;
}

/** The cells of a shape, clockwise from the upper left, each with the way it looks as part of a turn. `wide`: how wide
 *  each is, as part of the whole; without it all are alike. */
function cellsOf([t, r, b, l]: Shape, width: number, cx: number, reach: number, wide?: readonly number[]): { cells: Cell[]; at: number[] } {
  const cells: Cell[] = [];
  const at: number[] = [];
  const see = (dx: number, dy: number) => at.push((((Math.atan2(dx, -dy) / (2 * Math.PI)) % 1) + 1) % 1);
  const m = Math.max(t, b);
  const w = m ? (width - GAP * (m + 1)) / (m + 2) : width - cx - reach;
  /** The columns over the middle, or under it, from the left: the corner, those between, the other corner. */
  const strip = (row: "top" | "bottom") => {
    const own = stripOf([t, r, b, l], row).map((i) => (wide ? wide[i]! * width : w));
    let x = 0;
    return own.map((each) => {
      const from = x;
      x += each + GAP;
      return { x: from, w: each };
    });
  };
  const [over, under] = [strip("top"), strip("bottom")];
  const across = (row: "top" | "bottom", i: number) => {
    const { x, w: own } = (row === "top" ? over : under)[i + (l ? 1 : 0)]!;
    cells.push({ row, dir: x + own / 2 >= cx - 1 ? 1 : -1, x, w: own });
    see(((x + own / 2 - cx) / width) * 2, row === "top" ? -0.8 : 0.8);
  };
  const beside = (dir: 1 | -1, n: number, i: number) => {
    // those between two others on their side have the ring beside them, and all the room up to it
    const all = i === n - 1 && n > 1 ? under : over;
    const free = n > 2 && i > 0 && i < n - 1 ? width - cx - reach : m ? all[dir === 1 ? all.length - 1 : 0]!.w : w;
    cells.push({ row: dir === 1 ? "right" : "left", dir, x: dir === 1 ? width - free : 0, w: free });
    see(0.8 * dir, ((i + 0.5) / n - 0.5) * (m ? 1.5 : 1.7));
  };
  for (let i = 0; i < t; i++) across("top", i);
  for (let i = 0; i < r; i++) beside(1, r, i);
  for (let i = b - 1; i >= 0; i--) across("bottom", i);
  for (let i = l - 1; i >= 0; i--) beside(-1, l, i);
  return { cells, at };
}

/** Which cells of a shape stand beside each other over the middle, or under it, from the left. */
function stripOf([t, r, b, l]: Shape, row: "top" | "bottom"): number[] {
  const n = t + r + b + l;
  const middle = row === "top" ? [...Array(t).keys()] : [...Array(b).keys()].map((i) => t + r + b - 1 - i);
  return [...(l ? [row === "top" ? n - 1 : t + r + b] : []), ...middle, ...(r ? [row === "top" ? t : t + r - 1] : [])];
}

/** Px of the narrowest column and of one that sets every name on one line, and the steps between them. */
const NARROW = 164;
const BROAD = 296;
const STRIDE = 12;

/** What is asked about a branch while its place is looked for: the px it takes with all it has, by the width of its
 *  words, and the width at which none of its names takes more than two lines. */
interface Asks {
  tall: (l: Limb, w: number) => number;
  least: (l: Limb) => number;
  /** The width at which its own name stands on one line. */
  name: (l: Limb) => number;
}

/** How wide each cell is, as part of the whole: a branch gets more room as long as more of it is seen by it. `side`: the
 *  px beside the ring, which no corner may pass. `tall`: the px a cell has for its rows. */
function widthsOf(shape: Shape, inCell: readonly Limb[], width: number, side: number, tall: (cell: number) => number, asks: Asks): number[] {
  const [t, r, b, l] = shape;
  const m = Math.max(t, b);
  const even = Math.min((width - GAP * (m + 1)) / (m + 2), side);
  const out = inCell.map(() => even / width);
  if (!m) return out;
  const corner = (i: number) => (i >= t && i < t + r) || i >= t + r + b;
  for (const row of ["top", "bottom"] as const) {
    const those = stripOf(shape, row);
    // one that has a side for itself stands in both strips
    const alone = (i: number) => (l === 1 && i === t + r + b) || (r === 1 && i === t);
    const free = those.filter((i) => !alone(i));
    if (!free.length) continue;
    let left = width - GAP * (those.length - 1) - (those.length - free.length) * even;
    const sum = (all: readonly number[]) => all.reduce((a, c) => a + c, 0);
    const two = free.map((i) => Math.max(NARROW, asks.least(inCell[i]!) + TURN + 6));
    // a little more, where that sets the area's own name on one line
    const one = free.map((i, n) => {
      const w = asks.name(inCell[i]!) + TURN + 6;
      return w > two[n]! && w <= two[n]! + 24 && (!corner(i) || w <= side) ? w : two[n]!;
    });
    const least = sum(one) <= left ? one : two;
    const fits = sum(least) <= left;
    const wide = new Map(free.map((i, n) => [i, fits ? least[n]! : Math.min(NARROW, left / free.length)]));
    left -= [...wide.values()].reduce((a, c) => a + c, 0);
    // how many of its names are seen; and a name on one line is read faster than one on two
    const seen = (i: number, w: number) => {
      const all = asks.tall(inCell[i]!, w - TURN - 6);
      return inCell[i]!.twigs.length * Math.min(1, tall(i) / Math.max(1, all)) - all * 0.008;
    };
    while (left >= STRIDE) {
      let best: { i: number; to: number; gain: number } | null = null;
      for (const i of free) {
        const from = wide.get(i)!;
        const now = seen(i, from);
        for (let to = from + STRIDE; to <= Math.min(BROAD, corner(i) ? side : BROAD, from + left); to += STRIDE) {
          const gain = (seen(i, to) - now) / (to - from);
          if (gain > (best?.gain ?? 1e-4)) best = { i, to, gain };
        }
      }
      if (!best) break;
      left -= best.to - wide.get(best.i)!;
      wide.set(best.i, best.to);
    }
    // what is left goes to the narrower ones first
    const got = levelled(free.map((i) => wide.get(i)!), free.map((i) => (corner(i) ? side : Infinity)), left);
    free.forEach((i, n) => (out[i] = got[n]! / width));
  }
  return out;
}

/** Fills `more` into the lowest of `has`, as water would, none over what it holds at the `most`. */
function levelled(has: readonly number[], most: readonly number[], more: number): number[] {
  const at = (level: number) => has.map((w, i) => Math.max(w, Math.min(level, most[i]!)));
  let lo = Math.min(...has);
  let hi = Math.max(...has) + more;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid).reduce((a, w, k) => a + w - has[k]!, 0) > more) hi = mid;
    else lo = mid;
  }
  return at(lo);
}

/** Px that a branch has at the least where not too many stand there: over or under the middle, and beside it. */
const COLUMN = 186;
const STOREY = 105;
/** How many of `n` branches stand over the middle at the most, and on one side of it. More of them than have that room
 *  stand closer, there where it takes less from each: one too many must not fold all the others. */
function roomFor(n: number, width: number, height: number): { across: number; down: number } {
  let across = Math.max(0, Math.floor((width + GAP) / COLUMN) - 2);
  let down = Math.max(2, Math.floor(height / STOREY));
  while (2 * (across + down) < n) {
    if ((width + GAP) / (across + 3) / COLUMN > height / (down + 1) / STOREY) across += 1;
    else down += 1;
  }
  return { across, down };
}

/** Every way `n` branches can stand around the middle in this room. */
export function shapesFor(n: number, width: number, height: number): Shape[] {
  if (n <= 0) return [[0, 0, 0, 0]];
  if (n === 1) return [[0, 1, 0, 0]];
  const { across, down } = roomFor(n, width, height);
  const out: Shape[] = [];
  for (let r = 1; r <= down; r++)
    for (const l of [r, r - 1, r + 1]) {
      const left = n - r - l;
      if (l < 1 || l > down || left < 0) continue;
      for (const [t, b] of left % 2 ? [[(left + 1) / 2, (left - 1) / 2], [(left - 1) / 2, (left + 1) / 2]] : [[left / 2, left / 2]]) if (Math.max(t!, b!) <= across) out.push([t!, r, b!, l]);
    }
  if (!out.length) out.push([0, Math.ceil(n / 2), 0, Math.floor(n / 2)]);
  return out;
}

/** Gives each of `wants` a share of `have`: what it wants when all have room, else less from those that want most, but
 *  none less than its `least` while there is room for that. */
export function shared(wants: readonly number[], have: number, least: readonly number[] = wants.map(() => 0)): number[] {
  const sum = wants.reduce((a, b) => a + b, 0);
  if (sum <= have) return [...wants];
  const floor = wants.map((w, i) => Math.min(w, least[i]!));
  const low = floor.reduce((a, b) => a + b, 0);
  if (low >= have) return floor.map((x) => (x * have) / low);
  let lo = 0;
  let hi = Math.max(...wants);
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (wants.reduce((a, b, k) => a + Math.max(floor[k]!, Math.min(b, mid)), 0) > have) hi = mid;
    else lo = mid;
  }
  return wants.map((w, k) => Math.max(floor[k]!, Math.min(w, lo)));
}

interface Draft {
  limbs: LimbPlace[];
  loss: number;
  /** Lines that names take beyond their first. */
  broken: number;
  cols: readonly number[];
  sides: Sides;
}

interface Named {
  name: { h: number; wide: number; cut?: boolean };
  lines: readonly string[];
  text: { h: number; wide: number } | null;
  wide: number;
  h: number;
  broad: number;
}

/** Everything in one shape, `order` clockwise from its first cell, at one size of letters. `had`: how it stood in this
 *  room; then only what has to moves. */
function draft(byId: ReadonlyMap<string, Limb>, order: readonly string[], shape: Shape, hand: Hand, width: number, height: number, lens: Lens, show: Show, split: Stood["split"], asks: Asks, meant: Meant, cols?: readonly number[], had: Stood | null = null): Draft {
  const { ink, size, floor } = hand;
  const k = Math.max(0.72, Math.min(1, height / 640));
  const clear = Math.round(CLEAR * k);
  const pass = Math.round(PASS * k);
  const near = Math.round(size * 0.5);
  const mid = lens.y;
  const inCell = order.map((id) => byId.get(id)!);
  const letters = limbSize(size, floor);
  /** About how high the rows of a cell may be: a corner shares its side, the others end at the ring. */
  const about = (i: number) => {
    const [t, r, b, l] = shape;
    const corner = i >= t + r + b || (i >= t && i < t + r);
    const n = i >= t + r + b ? l : r;
    return (corner ? (n > 2 ? Math.max(height / 3, (height - inCell[i]!.twigs.length * 4) / n) : height / 2 - 14) : mid - lens.ry - clear) - lineOf(letters) - near;
  };
  const wides = cols ?? widthsOf(shape, inCell, width, width - lens.x - lens.rx - clear, about, asks);
  const { cells } = cellsOf(shape, width, lens.x, lens.rx + clear, wides);
  const words = (c: Cell) => c.w - TURN - 6;
  const named = cells.map((c, i): Named => {
    const l = inCell[i]!;
    // how many it holds stands on the outer side of its name, at times how many of them: room is kept for the longest
    const said = l.holds ? ink.split(l.name, WEIGHTS.limb, letters, words(c), { px: tailOfLimb(l.holds, ink, size, floor), first: c.dir === -1 }) : null;
    const lines = said?.lines ?? [];
    const own = ink.said(l.name, WEIGHTS.limb, letters, words(c), lineOf(letters));
    const name = !l.name ? { h: 0, wide: 0 } : said ? { h: Math.max(own.h, said.lines.length * lineOf(letters)), wide: said.wide } : own;
    const wide = name.wide;
    const text = l.text && show !== "few" ? ink.said(l.text, WEIGHTS.text, textSize(size, floor), words(c), textLineOf(textSize(size, floor))) : null;
    return { name, lines, text, wide, h: name.h + (text ? text.h + 2 : 0), broad: Math.max(wide, text?.wide ?? 0) };
  });
  // ---------- how each grows ----------
  const [, right, , left] = shape;
  const at = (i: number) => {
    const c = cells[i]!;
    const n = c.dir === 1 ? right : left;
    const first = cells.findIndex((x) => x.row === c.row);
    return { n, i: c.row === "right" ? i - first : n - 1 - (i - first) };
  };
  /** The name of a branch is being written: a thought that comes here, or new words for it. */
  const penned = (i: number) => !!inCell[i]!.penned || (meant.of.get(inCell[i]!.id) ?? 0) >= WRITES;
  const kinds = cells.map((c, i): Kind => {
    if (c.row === "top") return "up";
    if (c.row === "bottom") return "down";
    const place = at(i);
    if (place.n > 1 && place.i === 0) return "up";
    if (place.n > 1 && place.i === place.n - 1) return "down";
    const l = inCell[i]!;
    const before = had?.stands[l.id];
    const written = penned(i) || l.twigs.some((t) => t.mine || (meant.of.get(t.id) ?? 0) >= WRITES);
    const beside = c.w - named[i]!.wide - HAND;
    // it keeps the way it grew, unless no word stands there yet, or what is being written has too little room beside its name
    if (before && before.down.length + before.up.length && (before.kind === "both" || (before.kind === "side" && !(written && beside < size * THOUGHT)))) return before.kind;
    if (l.text) return "both";
    const long = Math.max(0, ...l.twigs.flatMap((t) => [...(t.bud ? [] : [t.name]), ...(t.names ?? [])].map((name) => ink.wide(name, lettersOf(t, size, floor).weight, lettersOf(t, size, floor).size) + (t.up ? 16 : 0))));
    // where somebody writes, the words begin under the name and have all the width
    if (l.twigs.length <= 7 && !written && beside >= Math.min(long, size * 17)) return "side";
    return "both";
  });
  const wide = (i: number) => (kinds[i] === "side" ? cells[i]!.w - named[i]!.wide - HAND : words(cells[i]!));
  /** How a branch stood that grows the same way now. */
  const stood = (i: number): Stands | null => {
    const s = had?.stands[inCell[i]!.id];
    return s && s.kind === kinds[i] ? s : null;
  };
  const press = cells.map(() => 0);
  /** What a row of a branch that stood has, so far out from where its words begin. */
  const across = (i: number, s: Stands) => {
    const c = cells[i]!;
    if (kinds[i] === "side") return () => c.w - 4 - s.shift - 10 - named[i]!.wide - 10 - FAN;
    return (away: number) => c.w - 6 - s.shift - TURN - s.lean * (away + lineOf(size) / 2);
  };
  /** The line that counts what hangs on it, when there is no room for more. */
  const counts = (i: number) => (inCell[i]!.twigs.some((t) => !t.bud) ? lineOf(size) : 0);
  /** Px of a branch that its name takes, with the air before its words. */
  const heads = cells.map((_, i) => (kinds[i] === "side" ? 0 : named[i]!.h + near * (kinds[i] === "both" ? 2 : 1)));
  /** What a branch takes at the least where somebody writes, 0 elsewhere: this it has before all that stands beside it. */
  const writes = cells.map((_, i) => {
    const s = stood(i);
    const px = writtenOf(inCell[i]!, hand, s, s ? across(i, s) : () => wide(i), meant) || (penned(i) ? counts(i) : 0);
    return px || penned(i) ? Math.max(heads[i]! + px, kinds[i] === "side" ? named[i]!.h * 2 + 8 : 0) : 0;
  });
  const wants = cells.map((_, i) => {
    const s = stood(i);
    if (s) {
      const { down, up, own } = needs(inCell[i]!, hand, s, meant, wide(i));
      press[i] = own;
      if (kinds[i] === "side") return Math.max(down, named[i]!.h * 2 + 8);
      return named[i]!.h + (down ? near + down : 0) + (up ? near + up : 0);
    }
    const crown = crownOf(inCell[i]!, hand, wide(i), Infinity, show);
    if (kinds[i] === "side") return Math.max(crown.h, named[i]!.h * 2 + 8);
    return named[i]!.h + (crown.h ? near * (kinds[i] === "both" ? 2 : 1) + crown.h : 0);
  }).map((px, i) => Math.max(px, writes[i]!));

  /** What each takes at the least, so that what is meant there has room; and what is left to one beside a field: its name
   *  and a line. */
  const musts = cells.map((_, i) => Math.max(writes[i]!, named[i]!.h + near * (kinds[i] === "both" ? 2 : 1) + mustOf(inCell[i]!, hand, wide(i), meant)));
  const bare = cells.map((_, i) => (kinds[i] === "side" ? named[i]!.h * 2 + 8 : heads[i]! + lineOf(size)));
  /** What a branch says is read under its name only where it has room there. Elsewhere it is put away, and read when it
   *  is asked for. */
  let silent = 0;
  const hush = (i: number) => {
    const n = named[i]!;
    const px = n.h - n.name.h;
    named[i] = { ...n, text: null, h: n.name.h, broad: n.wide };
    for (const all of [heads, wants, musts, bare]) all[i]! -= px;
    if (writes[i]) writes[i]! -= px;
    silent += 1;
  };
  /** The least a branch stands in: what is written there, or its name with what is asked about and the line that counts
   *  the others. */
  const asked = cells.map((_, i) => (named[i]!.text ? mustOf(inCell[i]!, hand, wide(i), meant, ASKED - 0.05) : 0));
  const stands = (i: number) => Math.max(writes[i]!, counts(i) ? heads[i]! + Math.max(asked[i]!, counts(i)) : named[i]!.h);

  // ---------- how high each stands ----------
  const top: number[] = [];
  const tall: number[] = [];
  const lanes = new Map<number, number>();
  const lane = (i: number) => {
    const n = Math.max(inCell[i]!.twigs.length, 1);
    return 9 + (n - 1) * pitch(n);
  };
  /** For each side the heights between which nothing over or under the middle may come. */
  const taken: Record<1 | -1, { from: number; to: number }> = { 1: { from: mid, to: mid }, [-1]: { from: mid, to: mid } };
  const sides: Sides = {};
  const hubOf = (i: number): number | null => (had?.hubs[inCell[i]!.id] ? had.hubs[inCell[i]!.id]!.y * height : null);
  const root = rootOf(inCell.map((l) => l.twigs.length));
  /** How far from the middle's height the strands of branch `i` reach `off` px beside the ring: they leave it as a fan and
   *  come together on their way to the passage. */
  const fan = (i: number, off: number): number => {
    const strands = Math.max(1, inCell[i]!.twigs.length);
    const at = Math.abs((lanes.get(i) ?? mid) - mid);
    const slim = at + ((strands - 1) * pitch(strands)) / 2;
    const wide = lens.ry * Math.sin(Math.min(Math.PI / 2, Math.atan(at / lens.ry / 1.1) + Math.PI * root * strands));
    const c = cells[i]!;
    const far = Math.max(60, (Math.abs((c.dir === 1 ? c.x : c.x + c.w) - lens.x) - lens.rx) / 2);
    const t = Math.max(0, Math.min(1, off / far));
    return Math.max(slim, wide + (slim - wide) * t * t * (3 - 2 * t));
  };
  for (const dir of [1, -1] as const) {
    const side = cells.flatMap((c, i) => (c.row === (dir === 1 ? "right" : "left") ? [i] : []));
    if (dir === -1) side.reverse();
    if (!side.length) continue;
    if (side.length === 1) {
      const i = side[0]!;
      tall[i] = Math.min(wants[i]!, height);
      top[i] = 0;
      // one half of it may be the taller: its strands come in where its name then stands
      let y = mid;
      if (kinds[i] === "both" && stood(i)) {
        y = hubOf(i) ?? mid;
        lanes.set(i, y);
      } else if (kinds[i] === "both") {
        const n = named[i]!.h;
        const both = halves(crownOf(inCell[i]!, hand, wide(i), height - n - near * 2, show), split[inCell[i]!.id] ?? null);
        y = between(both, { y: 0, h: height }, mid, n, near, lineOf(letters)) + lineOf(letters) / 2;
        lanes.set(i, y);
      }
      taken[dir] = { from: y - lane(i), to: y + lane(i) };
      continue;
    }
    const [a, z] = [side[0]!, side[side.length - 1]!];
    const inner = side.slice(1, -1);
    // one with little in it still leaves the branches over and under the middle, which begin beyond its strands, their room
    const least = (row: number) => (shape[row] ? height * 0.3 : 0);
    const ends = (of: readonly number[], a_ = 0, z_ = 0) => [Math.max(of[a]!, a_) + lane(a), ...inner.map((i) => of[i]!), Math.max(of[z]!, z_) + lane(z)];
    /** Those over the middle or under it that share the height with this side. */
    const shares = (row: "top" | "bottom") => cells.flatMap((c, k) => (c.row === row && (c.dir === dir || (dir === 1 ? c.x + c.w > lens.x + lens.rx : c.x < lens.x - lens.rx)) ? [k] : []));
    const have = height - (inner.length ? pass * (inner.length - 1) + 24 : 6);
    // texts go until every name has its place: those of what carries least first, the longest of them before the others
    const speak = [...side, ...shares("top"), ...shares("bottom")].filter((i) => named[i]!.text);
    if (speak.length) {
      const strips = (row: "top" | "bottom") => Math.max(0, ...shares(row).map((k) => stands(k) + lane(k) + 8));
      const low = () => ends(cells.map((_, i) => stands(i)), strips("top"), strips("bottom")).reduce((n, x) => n + x, 0);
      for (const i of speak.sort((x, y) => (writes[x] ? 1 : 0) - (writes[y] ? 1 : 0) || inCell[x]!.tier - inCell[y]!.tier || named[y]!.h - named[x]!.h)) {
        if (low() <= have) break;
        hush(i);
      }
    }
    // with nothing folded: what a side is shared out by when a branch came there or went, so that names come back
    const wish = cells.map((_, i) => Math.max(wants[i]!, named[i]!.h + near * (kinds[i] === "both" ? 2 : 1) + asks.tall(inCell[i]!, wide(i))));
    /** The same for a field over or under the middle: it needs the height beside it, up to the first strands of this side. */
    const strip = (row: "top" | "bottom") => Math.max(0, ...shares(row).map((k) => (writes[k] ? writes[k]! + lane(k) + 8 : 0)));
    const first = ends(writes, strip("top"), strip("bottom")).map((px, n) => (n === 0 ? (writes[a] || strip("top") ? px : 0) : n === side.length - 1 ? (writes[z] || strip("bottom") ? px : 0) : px));
    const got = shared(ends(had ? wish : wants, least(0), least(2)).map((px, n) => Math.max(px, first[n]!)), have, before(first, ends(musts), ends(bare), have, speak.length > 0));
    let from: number;
    let to: number;
    const ids = side.map((i) => inCell[i]!.id);
    const old = had?.sides[dir === 1 ? "1" : "-1"];
    // the strips over the middle, and those under it, share one height: what one of them gives, all of them give, and a
    // part of it stays theirs, so that none of them is left without a name
    const beside = (i: number) => cells.flatMap((c, k) => (c.row === cells[i]!.row && c.dir === cells[i]!.dir ? [k] : []));
    const most = (of: readonly number[]) => of.map((x, i) => (i === a || i === z ? Math.max(...beside(i).map((k) => of[k]!)) : x));
    const kept = old && old.ids.length === ids.length && old.ids.every((id, n) => id === ids[n]) ? held(old, ends(wants).map((px, n) => Math.max(px, first[n]!)), ends(wish), ends(most(musts), height * EDGE, height * EDGE), side.map((i) => press[i]!), first, ends(bare, height * EDGE, height * EDGE), height, pass) : null;
    if (kept) {
      [from, to] = [kept.from, kept.to];
      inner.forEach((i, n) => ([top[i], tall[i]] = [kept.inner[n]!.y, kept.inner[n]!.h]));
    } else if (inner.length) {
      const own = got.slice(1, -1);
      const sum = own.reduce((x, y) => x + y, 0) + pass * (own.length - 1);
      const [u, d] = [got[0]! + 12, got[got.length - 1]! + 12];
      const free = height - u - d - sum;
      const spread = own.length > 1 ? Math.min(free / (own.length + 1), 34) : 0;
      const all = sum + spread * (own.length - 1);
      let y = Math.min(Math.max(mid - all / 2, u), height - d - all);
      from = y - 12;
      inner.forEach((i, n) => {
        top[i] = y;
        tall[i] = own[n]!;
        y += own[n]! + pass + spread;
      });
      to = y - pass - spread + 12;
    } else {
      // two share the height: where they meet may lie anywhere beside the ring
      const free = height - 6 - got[0]! - got[1]!;
      const meet = Math.min(Math.max(mid, got[0]! + 3), height - got[1]! - 3);
      const y = free > 0 ? meet : got[0]! + 3;
      const beside = Math.min(Math.max(y, mid - lens.ry * 0.72), mid + lens.ry * 0.72);
      [from, to] = [beside - 3, beside + 3];
    }
    sides[dir === 1 ? "1" : "-1"] = { ids, from, to, inner: inner.map((i) => ({ y: top[i]!, h: tall[i]! })) };
    lanes.set(a, from - lane(a) / 2);
    lanes.set(z, to + lane(z) / 2);
    [top[a], tall[a]] = [0, Math.max(0, from - lane(a))];
    [top[z], tall[z]] = [to + lane(z), Math.max(0, height - to - lane(z))];
    taken[dir] = { from: from - lane(a), to: to + lane(z) };
  }
  const ringed = lens.ry + clear;
  const offOf = (c: Cell) => ((c.dir === 1 ? c.x : c.x + c.w) - lens.x) * c.dir;
  /** How high the strands of those beside the ring come over it, or under it, on each side. */
  const over: Record<string, number> = {};
  const strips = cells.flatMap((c, i) => (c.row === "top" || c.row === "bottom" ? [{ c, i, off: offOf(c) }] : []));
  for (const { c, i, off } of strips.sort((a, b) => b.off - a.off)) {
    const up = c.row === "top";
    const past = off > lens.rx * 0.8;
    const free = (dir: 1 | -1) => (up ? taken[dir].from : height - taken[dir].to) - 8;
    let room: number;
    if (past) {
      // beside the ring's shoulder: its strands run under it, the lower the closer it stands to the ring
      const shoulder = Math.max(0.34, Math.sqrt(Math.max(0, 1 - ((off - 30) / lens.rx) ** 2)));
      const side = cells.flatMap((x, k) => (x.row === (c.dir === 1 ? "right" : "left") ? [k] : []));
      const next = side.length ? fan(up === (c.dir === 1) ? side[0]! : side[side.length - 1]!, off - lens.rx) + 4 : 0;
      const line = Math.min((up ? mid : height - mid) - Math.max(lens.ry * shoulder, next), free(c.dir)) - lane(i);
      room = line;
      lanes.set(i, up ? line + lane(i) / 2 : height - line - lane(i) / 2);
      const rises = (up ? mid : height - mid) - line - lane(i) / 2;
      // its roots reach so far around the ring that its strands begin under the words of the one over it
      if (Math.atan2(1.1, rises / lens.ry) - Math.PI * root * inCell[i]!.twigs.length < Math.asin(Math.min(1, off / lens.rx) * 0.9)) over[`${c.row}${c.dir}`] = line;
    } else {
      room = Math.min((up ? mid : height - mid) - ringed, (over[`${c.row}${c.dir}`] ?? Infinity) + 1);
      if (c.x + c.w > lens.x + lens.rx) room = Math.min(room, free(1));
      if (c.x < lens.x - lens.rx) room = Math.min(room, free(-1));
    }
    tall[i] = Math.max(0, room);
    if (named[i]!.text && stands(i) > tall[i]! + 1) hush(i);
    top[i] = up ? 0 : height - tall[i]!;
  }
  cells.forEach((_, i) => named[i]!.text && named[i]!.h > tall[i]! + 1 && hush(i));

  let loss = silent * SILENT;
  const limbs = cells.map((c, i): LimbPlace => {
    const l = inCell[i]!;
    const kind = kinds[i]!;
    const alone = c.row !== "top" && c.row !== "bottom" && at(i).n === 1;
    let n = named[i]!;
    // a name that somebody writes, longer than there is room for: whole lines of it, and the rest is moved on in its field
    const holds = alone ? height : tall[i]!;
    if (n.name.h > holds && penned(i)) {
      const h = linesIn(holds, lineOf(letters));
      n = { ...n, name: { ...n.name, h, cut: true }, h: n.h - n.name.h + h };
    }
    const budget = kind === "side" ? tall[i]! : (alone ? height : tall[i]!) - n.h - near * (kind === "both" ? 2 : 1);
    const cell: Box = { x: c.x, y: top[i]!, w: c.w, h: alone ? height : tall[i]! };
    const s = show === "names" ? stood(i) : null;
    let hub = s ? hubOf(i) : null;
    let crown: Crown;
    if (s && hub !== null) {
      const { down, up } = needs(l, hand, s, NONE_MEANT);
      const half = l.name ? lineOf(letters) / 2 : 0;
      let room: { down: readonly [number, number]; up: readonly [number, number] } = { down: [0, budget], up: [0, 0] };
      if (kind === "both") {
        // a half without words takes no room; and where not all has room that stood there, its name does not leave its cell
        const [first, last] = [cell.y + half, Math.max(cell.y, cell.y + cell.h - n.h) + half];
        hub = Math.max(Math.min(hub, last - (down ? near + down : 0)), first + (up ? up + near : 0));
        hub = Math.max(Math.min(hub, last), first);
        const rooms = (at: number) => ({ down: [0, cell.y + cell.h - (at - half) - n.h - near] as const, up: [0, at - half - near - cell.y] as const });
        room = rooms(hub);
        crown = settle(l, hand, s, room, across(i, s), meant);
        const { short } = crown.settled!;
        if (short) {
          // what is being written lacks room on its half: the name moves toward the other one, as far as that has any
          const to = short.half ? Math.min(hub + short.px, cell.y + cell.h - n.h + half) : Math.max(hub - short.px, cell.y + half);
          if (to !== hub) crown = settle(l, hand, s, rooms((hub = to)), across(i, s), meant);
        }
      } else {
        if (kind === "side") {
          hub = Math.max(Math.min(hub, cell.y + cell.h - s.from - down), cell.y - s.from);
          room = { down: [cell.y - hub - s.from, cell.y + cell.h - hub - s.from], up: [0, 0] };
        }
        crown = settle(l, hand, s, room, across(i, s), meant);
      }
    } else crown = crownOf(l, hand, wide(i), budget, show, meant);
    loss += crown.loss + (n.h > tall[i]! + 1 ? 20 : 0);
    const one: At = { l, crown, cell, dir: c.dir, kind, named: n, near, hand, lens, width, lane: lanes.get(i) ?? null, split: split[l.id] ?? null, stays: crown.settled && s && hub !== null ? { hub, shift: s.shift, lean: s.lean, from: s.from } : null };
    return kind === "side" ? beside(one) : along(one);
  });
  const seen = limbs.filter((l) => !isLeft(l.id));
  const broken = seen.reduce((sum, l) => sum + l.twigs.reduce((k, t) => k + (t.bud || t.open ? 0 : (Math.round(t.h / lineOf(t.size)) - 1) ** 1.5), 0), 0);
  return { limbs: seen, loss, broken, cols: wides, sides };
}

/** What it costs that a text is put away: many names fold before that. */
const SILENT = 12;
/** What each of one side has at the least of `have`: where that is not enough for all, what is being written (`first`) has
 *  it before the others, and they a name and a line (`bare`) before the rest of what is meant there; so it is without
 *  writing too where `texts` stand under the names. */
function before(first: readonly number[], musts: readonly number[], bare: readonly number[], have: number, texts: boolean): readonly number[] {
  const sum = (all: readonly number[]) => all.reduce((n, x) => n + x, 0);
  if ((!sum(first) && !texts) || sum(musts) <= have) return musts;
  const others = shared(musts.map((x, i) => (first[i] ? 0 : x)), Math.max(0, have - sum(first)), bare.map((x, i) => (first[i] ? 0 : x)));
  return first.map((px, i) => px || others[i]!);
}

/** The part of the height that a strip over or under the middle keeps, whatever is asked beside it. */
const EDGE = 0.19;
/** Px that are worth moving something for: a line of names. */
const LEAST = 14;
/** The branches of one side where they stood. One that needs more than it had takes it from those beside it that have it
 *  to spare, then from what is not meant there (`least`: what is) for what the person wrote or asks about (`press`), and only what lies between the two moves. `wish`: what each takes with nothing folded: it gets that where
 *  room lies idle there, and at least a line of it. `first`: what one takes where somebody writes; for that the others
 *  give all but `bare`. */
function held(old: Side, need: readonly number[], wish: readonly number[], least: readonly number[], press: readonly number[], first: readonly number[], bare: readonly number[], height: number, pass: number): Pick<Side, "from" | "to" | "inner"> {
  const have = [old.from, ...old.inner.map((c) => c.h), height - old.to];
  const gaps = [(old.inner[0]?.y ?? old.to) - old.from, ...old.inner.map((c, n) => (old.inner[n + 1]?.y ?? old.to) - c.y - c.h)];
  // room that lies idle beside it comes before what others have
  const idles = (i: number, up: number, least: number) => {
    if (!old.inner.length) return;
    for (const g of [i - 1, i]) {
      const idle = Math.min(up - have[i]!, (gaps[g] ?? 0) - pass);
      if (idle < least) continue;
      gaps[g]! -= idle;
      have[i]! += idle;
    }
  };
  have.forEach((_, i) => {
    idles(i, need[i]!, 0.5);
    const near = [...have.keys()].filter((j) => j !== i).sort((x, y) => Math.abs(x - i) - Math.abs(y - i));
    for (const j of near) {
      const lack = need[i]! - have[i]!;
      if (lack <= 0.5) break;
      const take = Math.min(lack, Math.max(0, have[j]! - need[j]!));
      have[j]! -= take;
      have[i]! += take;
    }
    // what is meant here comes before what is not meant there
    for (const j of near) {
      const lack = Math.min(press[i]!, need[i]! - have[i]!);
      if (lack <= 0.5) break;
      const take = Math.min(lack, Math.max(0, Math.min(have[j]!, need[j]!) - least[j]!));
      have[j]! -= take;
      have[i]! += take;
    }
  });
  first.forEach((px, i) => {
    for (const j of [...have.keys()].filter((j) => j !== i).sort((x, y) => Math.abs(x - i) - Math.abs(y - i))) {
      const lack = px - have[i]!;
      if (lack <= 0.5) break;
      const take = Math.min(lack, Math.max(0, have[j]! - Math.max(bare[j]!, first[j]!)));
      have[j]! -= take;
      have[i]! += take;
    }
  });
  have.forEach((_, i) => idles(i, wish[i]!, LEAST));
  let y = have[0]! + gaps[0]!;
  const inner = old.inner.map((_, n) => {
    const at = y;
    y += have[n + 1]! + gaps[n + 1]!;
    return { y: at, h: have[n + 1]! };
  });
  return { from: have[0]!, to: height - have[have.length - 1]!, inner };
}

interface At {
  l: Limb;
  crown: Crown;
  cell: Box;
  dir: 1 | -1;
  kind: Kind;
  named: Named;
  near: number;
  hand: Hand;
  lens: Lens;
  width: number;
  lane: number | null;
  split: string | null;
  /** It stood already: where its strands come together, how much it leans and where its words begin. */
  stays: { hub: number; shift: number; lean: number; from: number } | null;
}

const place = (x: number, y: number, dir: 1 | -1, w: number, wide: number, h: number, size: number, line: number): Place => ({ x, y, dir, w, wide, h, size, end: { x: x - dir * GUT, y: y + line / 2 } });

type Set_ = Pick<LimbPlace, "twigs" | "groups" | "more">;

/** Puts the rows of a branch where `at` says: the inner edge of a row by its height and how far out it stands. */
function lay(out: Set_, l: Limb, { rows }: Rows, dir: 1 | -1, indent: number, way: TwigPlace["way"], at: (r: Row, away: number) => { x: number; y: number; w: number }): void {
  const of = new Map(l.twigs.map((t) => [t.id, t]));
  let away = 0;
  for (const r of rows) {
    away += r.air;
    const { x, y, w } = at(r, away);
    const one: Place = { ...place(x + dir * r.depth * indent, y, dir, w - r.depth * indent, r.wide - r.depth * indent, r.h, r.size, lineOf(r.size)), ...(r.cut ? { cut: true } : {}) };
    if (r.kind === "group") out.groups.push({ ...one, name: r.id });
    else if (r.kind === "more") out.more = one;
    else {
      const t = of.get(r.id)!;
      out.twigs.push({ ...one, id: r.id, limb: l.id, tier: t.tier, up: r.up, depth: r.depth, open: r.open, bud: !!t.bud, way });
    }
    away += r.h;
  }
}

/** Where the name of a branch begins that goes both ways: beside the middle, as far as its halves leave it there. */
function between({ up, down }: { up: Rows; down: Rows }, cell: Pick<Box, "y" | "h">, middle: number, named: number, near: number, line: number): number {
  const [over, under] = [up.h ? up.h + near : 0, down.h ? down.h + near : 0];
  const at = middle >= cell.y && middle <= cell.y + cell.h ? middle - line / 2 : cell.y + up.h + near;
  return Math.min(Math.max(at, cell.y + over), cell.y + cell.h - named - under);
}

/** A branch that goes along its words, each of them bending off it: up, down, or both ways from its name. */
function along({ l, crown, cell, dir, kind, named, near, hand, lens, width, lane, split, stays }: At): LimbPlace {
  const { size, floor } = hand;
  const inner = dir === 1 ? cell.x : cell.x + cell.w;
  const outer = dir === 1 ? cell.x + cell.w : cell.x;
  const slack = Math.max(0, cell.w - TURN - 6 - Math.max(named.broad, crown.wide));
  // one that stands over the middle itself has the middle under its own
  const amid = cell.x < lens.x - 40 && cell.x + cell.w > lens.x + 40;
  // one that stood keeps its place, unless its name has become too long for that
  const shift = stays ? Math.min(stays.shift, Math.max(0, cell.w - TURN - 6 - named.broad)) : amid ? Math.min(slack, Math.max(0, lens.x - cell.x - (TURN + Math.max(named.broad, crown.wide)) / 2)) : Math.min(slack * 0.42, 70);
  const settled = crown.settled;
  const both = kind !== "both" ? null : settled ? { ...settled, first: split } : halves(crown, split);
  // the farther out, the more a branch leans away from the middle
  const far = Math.min(1, Math.abs(inner - lens.x) / (width / 2));
  const lean = stays ? stays.lean : Math.min((slack - shift) / Math.max(60, both ? Math.max(both.down.h, both.up.h) : crown.h), 0.05 + 0.15 * far);
  const hubX = inner + dir * (6 + shift);
  const letters = limbSize(size, floor);
  const line = lineOf(letters);
  // where its name begins: at the end toward the ring, or between its two halves beside it
  const first = both
    ? stays
      ? stays.hub - (l.name ? line / 2 : 0)
      : between(both, cell, lens.y, named.h, near, line)
    : kind === "up"
      ? cell.y + cell.h - named.h
      : cell.y;
  const hub = { x: hubX, y: first + (l.name ? line / 2 : 0) };
  const wide = (x: number) => Math.max(60, Math.abs(outer - x));
  const nameX = hubX + dir * (TURN - 9);
  const name = { ...place(nameX, first, dir, wide(nameX), named.wide, named.name.h, letters, line), ...(named.name.cut ? { cut: true } : {}) };
  const letter = textSize(size, floor);
  const text = named.text ? place(nameX, first + named.name.h + 2, dir, wide(nameX), named.text.wide, named.text.h, letter, textLineOf(letter)) : null;
  const out: Set_ = { twigs: [], groups: [], more: null };
  const x = (away: number) => hubX + dir * (TURN + lean * away);
  const down = (r: Row, away: number) => ({ x: x(away + r.h / 2), y: first + named.h + near + away, w: wide(x(away + r.h / 2)) });
  const up = (r: Row, away: number) => ({ x: x(away + r.h / 2), y: first - near - away - r.h, w: wide(x(away + r.h / 2)) });
  const single = both ? null : crown.rows(crown.keep, kind === "up", true);
  if (both) {
    lay(out, l, both.down, dir, step(size), "down", down);
    lay(out, l, both.up, dir, step(size), "up", up);
  } else lay(out, l, single!, dir, step(size), kind === "up" ? "up" : "down", kind === "up" ? up : down);
  const stands: Stands = { kind, down: slotsOf(both?.down ?? single!, size, l.twigs), up: both ? slotsOf(both.up, size, l.twigs) : [], shift, lean, from: 0, ...(l.names ? { names: l.names } : {}) };
  return { id: l.id, kind, dir, cell, hub, lean, lane: both ? hub.y : lane, name, lines: named.lines, text, ...out, hidden: crown.hidden.map((t) => t.id), split: both?.first ?? null, stands };
}

/** A branch beside the middle: it runs under its name and opens like a hand. */
function beside({ l, crown, cell, dir, named, hand, lens, stays }: At): LimbPlace {
  const { size, floor } = hand;
  const inner = dir === 1 ? cell.x : cell.x + cell.w;
  const outer = dir === 1 ? cell.x + cell.w : cell.x;
  const slack = Math.max(0, cell.w - (HAND + named.wide + crown.wide));
  // its strands run under the name side by side
  const n = Math.max(1, l.twigs.length);
  const air = 3 + ((n - 1) / 2) * pitch(n);
  const middle = lens.y >= cell.y && lens.y <= cell.y + cell.h ? lens.y : cell.y + cell.h / 2;
  const shift = stays ? Math.min(stays.shift, Math.max(0, cell.w - 14 - named.wide)) : Math.min(slack * 0.3, 46);
  const hub = { x: inner + dir * (4 + shift), y: stays ? stays.hub : Math.max(cell.y + Math.max(crown.h / 2, named.name.h + 4), Math.min(middle, cell.y + cell.h - crown.h / 2)) };
  const letters = limbSize(size, floor);
  const name = { ...place(hub.x + dir * 10, hub.y - named.name.h - air, dir, named.wide + 4, named.wide, named.name.h, letters, lineOf(letters)), ...(named.name.cut ? { cut: true } : {}) };
  const from = hub.x + dir * (10 + named.wide + 10 + FAN);
  const half = Math.max(crown.h / 2, 40);
  const start = stays ? hub.y + stays.from - (crown.settled?.before ?? 0) : hub.y - crown.h / 2;
  const out: Set_ = { twigs: [], groups: [], more: null };
  const rows = crown.rows(crown.keep, false, true);
  lay(out, l, rows, dir, step(size), "side", (r, away) => {
    const y = start + away;
    const x = from - dir * 14 * Math.min(1, Math.abs((y + r.h / 2 - hub.y) / half)) ** 2;
    return { x, y, w: Math.max(60, Math.abs(outer - x)) };
  });
  return { id: l.id, kind: "side", dir, cell, hub, lean: 0, lane: null, name, lines: named.lines, text: null, ...out, hidden: crown.hidden.map((t) => t.id), split: null, stands: { kind: "side", down: slotsOf(rows, size, l.twigs), up: [], shift, lean: 0, from: start - hub.y, ...(l.names ? { names: l.names } : {}) } };
}

// ---------- the map ----------

/** A place that a branch left: what stands beside it stays where it is, until the room is needed or another comes. */
const LEFT = "left:";
const isLeft = (id: string): boolean => id.startsWith(LEFT);
const left_ = (id: string): Limb => ({ id, name: "", text: "", hue: null, draft: false, tier: 0, twigs: [], holds: 0, asked: false, shut: false, empty: true });
/** One place more or less in a row of a shape: 0 over the middle, 1 on the right, 2 under it, 3 on the left. */
const with_ = (shape: Shape, row: number, by: 1 | -1): Shape => shape.map((x, i) => (i === row ? x + by : x)) as unknown as Shape;

/** How a map stood: its hubs as parts of its width and height, its letters, and where branches that go both ways were
 *  parted. Kept unless another way shows clearly more. */
export interface Stood {
  hubs: Readonly<Record<string, P>>;
  size: number;
  split: Readonly<Record<string, string>>;
  shape: Shape;
  order: readonly string[];
  cols: readonly number[];
  sides: Sides;
  stands: Readonly<Record<string, Stands>>;
  width: number;
  height: number;
  /** How much was folded when this way was last weighed against others. */
  loss: number;
}
export const stoodOf = (plan: Plan): Stood => ({
  hubs: Object.fromEntries(plan.limbs.map((l) => [l.id, { x: l.hub.x / plan.width, y: l.hub.y / plan.height }])),
  size: plan.size,
  split: Object.fromEntries(plan.limbs.flatMap((l) => (l.split ? [[l.id, l.split]] : []))),
  shape: plan.shape,
  order: plan.order,
  cols: plan.cols,
  sides: plan.sides,
  stands: Object.fromEntries(plan.limbs.map((l) => [l.id, l.stands])),
  width: plan.width,
  height: plan.height,
  loss: plan.loss,
});

export interface Asked {
  width: number;
  height: number;
  /** The smallest letters the app allows, in px. */
  floor: number;
  homes: Homes;
  was?: Stood | null;
  show?: Show;
  /** What is meant right now: it stands there by its name, and what is not steps aside. */
  meant?: Meant;
  /** The map was just opened: it is put together anew when that shows clearly more. Under somebody's eyes it never is. */
  opened?: boolean;
  /** Only what is meant is another, for as long as it is asked about: letters and columns stay. */
  only?: boolean;
  /** It keeps how it is put together: looked at from nearer or farther, and in one area while only what is meant is
   *  another. */
  like?: Pick<Plan, "shape" | "order" | "size" | "cols"> | null;
}

/** The ring in the middle: as large as its words need, and no larger than the room bears. `first`: the design is only a
 *  sentence yet, which is read there. */
export function lensFor(width: number, height: number, first = false): Lens {
  const ry = first ? Math.max(90, Math.min(150, height * 0.24)) : Math.max(76, Math.min(120, height * 0.142));
  const rx = Math.max(112, Math.min(ry * 1.62, width * (first ? 0.26 : 0.155)));
  return { x: width / 2, y: height / 2, rx, ry };
}

const NEVER: Stood["split"] = {};

export function planOf(scene: Scene, ink: Ink, asked: Asked): Plan {
  const { width, height, floor, homes, was, show = "names", like, meant = NONE_MEANT, opened = false, only = false } = asked;
  const { limbs } = scene;
  const lens = lensFor(width, height, limbs.every((l) => l.id === ASK));
  const n = limbs.length;
  if (!n) return { width, height, size: LARGEST, lens, shape: [0, 0, 0, 0], order: [], limbs: [], cols: [], sides: {}, loss: 0 };
  const byId = new Map(limbs.map((l) => [l.id, l]));
  const free = (order: readonly string[]) => order.forEach((id) => isLeft(id) && byId.set(id, left_(id)));
  if (like) free(like.order);
  const small = Math.max(floor, SMALL);
  const large = Math.max(show === "few" ? POSTER : LARGEST, floor * 1.12);
  const split = was?.split ?? NEVER;
  // each branch is tried in many places: what is known of it is kept
  const known = new Map<string, number>();
  const once = (key: string, find: () => number): number => {
    let x = known.get(key);
    if (x === undefined) known.set(key, (x = find()));
    return x;
  };
  const asksAt = (size: number): Asks => ({
    tall: (l, w) => once(`${size}:${Math.round(w)}:${l.id}`, () => crownOf(l, { ink, size, floor }, w, Infinity, show).h),
    least: (l) =>
      once(`${size}:${l.id}`, () => {
        const names = l.twigs.flatMap((t) => (t.bud ? [] : [{ name: t.name, ...lettersOf(t, size, floor), in: t.up ? step(size) : 0 }]));
        let w = 130;
        while (w < BROAD && names.some((t) => ink.fill(t.name, t.weight, t.size, w - t.in).lines > 2)) w += STRIDE;
        return w;
      }),
    name: (l) => once(`${size}:${l.id}:name`, () => ink.wide(l.name, WEIGHTS.limb, limbSize(size, floor)) + tailOfLimb(l.holds, ink, size, floor) + 2),
  });
  const at = (shape: Shape, order: readonly string[], size: number, cols?: readonly number[], had: Stood | null = null) => draft(byId, order, shape, { ink, size, floor }, width, height, lens, show, split, asksAt(size), meant, cols, had);
  const largest = (shape: Shape, order: readonly string[], from: number, to: number, cols?: readonly number[], had: Stood | null = null): { made: Draft; size: number } => {
    for (let s = from; s > to; s -= 0.5) {
      const made = at(shape, order, s, cols, had);
      if (made.loss <= 0.5) return { made, size: s };
    }
    return { made: at(shape, order, to, cols, had), size: to };
  };
  if (like && like.order.filter((id) => !isLeft(id)).length === n && like.order.every((id) => byId.has(id))) {
    let { made, size } = show === "few" ? largest(like.shape, like.order, large, like.size, like.cols) : { made: at(like.shape, like.order, like.size, like.cols), size: like.size };
    if (show === "names" && made.loss > 0.5 && size > small) ({ made, size } = largest(like.shape, like.order, size - 0.5, small, like.cols));
    // what is asked about stands there by its name, if need be in another shape
    if (!only || !made.limbs.some((l) => asksFor(byId.get(l.id)!, l.hidden, meant))) return { width, height, size, lens, shape: like.shape, order: [...like.order], limbs: made.limbs, cols: like.cols, sides: made.sides, loss: made.loss };
  }
  interface Try {
    made: Draft;
    size: number;
    cost: number;
    shape: Shape;
    order: string[];
  }
  const done = ({ made, size, shape, order }: Try, loss: number): Plan => ({ width, height, size, lens, shape, order, limbs: made.limbs, cols: made.cols, sides: made.sides, loss });
  const moved = (made: Draft) => (was ? made.limbs.reduce((sum, l) => sum + (was.hubs[l.id] ? 1.6 * Math.min(1, Math.hypot(l.hub.x - was.hubs[l.id]!.x * width, l.hub.y - was.hubs[l.id]!.y * height) / 260) : 0), 0) : 0);
  const attempt = (shape: Shape, order: string[], more: number): Try => {
    const first = at(shape, order, small);
    const { made, size } = first.loss <= 0.5 ? largest(shape, order, large, small) : { made: first, size: small };
    return { made, size, shape, order, cost: costOf(made, size, shape) + more };
  };
  const costOf = (made: Draft, size: number, shape: Shape) => made.loss * 3 + made.broken * 0.5 - (size - small) * 2 + uneven(shape) + moved(made);
  const ring = around(limbs.map((l) => l.id), homes);
  const names = limbs.reduce((sum, l) => sum + l.twigs.length, 0);
  // ---------- what stood stays, and what comes or goes finds or leaves a place among it ----------
  const stays = was && (show === "names" || (show === "texts" && !only)) && was.width === width && was.height === height && was.cols?.length === was.order.length && was.size >= small ? settled(was) : null;
  // put together anew only as it is opened, and only when that shows clearly more
  if (stays && (!opened || stays.made.loss <= was!.loss + Math.max(4, names * 0.06))) return done(stays, was!.loss);

  /** What it costs that names move which somebody has learnt the places of. */
  function shifted(made: Draft, had: Stood): number {
    return made.limbs.reduce((sum, l) => {
      const h = had.hubs[l.id];
      return h ? sum + (1 + l.twigs.length) * 0.25 * Math.min(1, Math.hypot(l.hub.x - h.x * width, l.hub.y - h.y * height) / 60) : sum;
    }, 0);
  }

  function settled(had: Stood): Try | null {
    const come = ring.filter((id) => !had.order.includes(id));
    const gone = had.order.filter((id) => !byId.has(id) && !isLeft(id));
    if (come.length + gone.length > Math.max(2, n / 3)) return null;
    // one that comes back finds its own place
    const order = had.order.map((id) => (byId.has(id) ? id : isLeft(id) && come.includes(id.slice(LEFT.length)) ? id.slice(LEFT.length) : isLeft(id) ? id : LEFT + id));
    free(order);
    const put = (shape: Shape, order: string[], cols?: readonly number[]): Try => {
      let one = { made: at(shape, order, had.size, cols, had), size: had.size };
      // letters a little smaller before a name folds
      if (one.made.loss > 0.5 && had.size > small && !only) {
        const less = largest(shape, order, had.size - 0.5, small, cols, had);
        if (less.made.loss < one.made.loss - 0.5) one = less;
      }
      return { ...one, shape, order, cost: costOf(one.made, one.size, shape) + shifted(one.made, had) };
    };
    const { across, down } = roomFor(n, width, height);
    const holds = ([t, r, b, l]: Shape) => Math.max(t, b) <= across && r >= 1 && r <= down && l >= (n > 1 ? 1 : 0) && l <= down && Math.abs(r - l) <= 2;
    let now = put(had.shape, order, had.cols);
    if (only) return now;
    for (const id of come) {
      if (now.order.includes(id)) continue;
      const tries: Try[] = now.order.flatMap((o, i) => (isLeft(o) ? [put(now.shape, now.order.map((x, k) => (k === i ? id : x)))] : []));
      let from = 0;
      now.shape.forEach((many, row) => {
        const shape = with_(now.shape, row, 1);
        if (holds(shape)) for (let i = 0; i <= many; i++) tries.push(put(shape, [...now.order.slice(0, from + i), id, ...now.order.slice(from + i)]));
        from += many;
      });
      if (!tries.length) return null;
      now = tries.reduce((a, b) => (b.cost < a.cost ? b : a));
    }
    // a place that stands free is given up when its room is needed
    for (const id of now.order.filter(isLeft)) {
      if (now.made.loss <= 0.5) break;
      const i = now.order.indexOf(id);
      let k = i;
      const row = now.shape.findIndex((many) => (k < many ? true : ((k -= many), false)));
      const shape = with_(now.shape, row, -1);
      if (!holds(shape)) continue;
      const one = put(shape, now.order.filter((x) => x !== id));
      if (one.made.loss < now.made.loss - 0.9) now = one;
    }
    // much went: the letters grow when they can by much
    if (now.made.loss <= 0.5 && now.size + 1.5 <= large) {
      const more = largest(now.shape, now.order, large, now.size + 1.5);
      if (more.made.loss <= 0.5) now = { ...now, ...more };
    }
    return now;
  }

  let best: Try | null = null;
  for (const shape of shapesFor(n, width, height)) {
    const { at: ways } = cellsOf(shape, width, lens.x, lens.rx);
    const nearest = turned(ring.map((id) => homes[id] ?? 0), ways);
    for (const by of n > 2 ? [nearest, (nearest + 1) % n, (nearest + n - 1) % n] : [nearest]) {
      const order = ways.map((_, i) => ring[(((i - by) % n) + n) % n]!);
      const one = attempt(shape, order, by === nearest ? 0 : 2.5);
      if (!best || one.cost < best.cost) best = one;
    }
  }
  let now: Try = best!;
  // much is folded: two branches change places when that shows clearly more
  for (let round = 0; round < 3 && now.made.loss > 2 && n > 2; round++) {
    let better: Try | null = null;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(byId.get(now.order[i]!)!.twigs.length - byId.get(now.order[j]!)!.twigs.length) < 3) continue;
        const order = [...now.order];
        [order[i], order[j]] = [order[j]!, order[i]!];
        const one = attempt(now.shape, order, (round + 1) * 2.5);
        if (one.cost < (better ?? now).cost - 0.5) better = one;
      }
    if (!better) break;
    now = better;
  }
  if (stays && stays.made.loss - now.made.loss < Math.max(7, names * 0.1)) return done(stays, stays.made.loss);
  let { made, size } = now;
  // letters keep their size as long as it does, and grow only when they can by much
  if (was && size > was.size && size - was.size < 1.5 && was.size >= small) {
    const same = at(now.shape, now.order, was.size);
    if (same.loss <= 0.5) [made, size] = [same, was.size];
  }
  return done({ ...now, made, size }, made.loss);
}

/** A shape that leaves a side empty looks as if something were missing. */
const uneven = ([t, r, b, l]: Shape): number => Math.abs(t - b) * 0.8 + Math.abs(r - l) * 0.8 + (t + b === 0 && r + l > 6 ? 1.5 : 0);

/** What stands under `id` has room enough to be written there: it goes beyond no edge of the map and pushes no other name
 *  over one, and where not all of its lines have room, three of them at the least. */
export function roomy(plan: Plan, id: string): boolean {
  const p = plan.limbs.find((l) => l.id === id)?.name ?? plan.limbs.flatMap((l) => l.twigs).find((t) => t.id === id);
  const within = plan.limbs.flatMap((l) => [l.name, ...l.twigs]).every((n) => n.y > -4 && n.y + n.h < plan.height + 4);
  return !!p && within && (!p.cut || p.h >= 3 * lineOf(p.size));
}

/** The largest box around the middle that covers no word, up to `most`: what is read there covers nothing. */
export function clearing(plan: Plan, most: { w: number; h: number }): { w: number; h: number } {
  const { x: cx, y: cy, rx, ry } = plan.lens;
  const rows: Box[] = [];
  const see = (p: Place | null) => p && rows.push({ x: p.dir === 1 ? p.x : p.x - p.wide, y: p.y, w: p.wide, h: p.h });
  for (const l of plan.limbs) {
    if (l.name.wide) see(l.name);
    // and none of the places where branches begin
    rows.push({ x: l.hub.x - 7, y: l.hub.y - 7, w: 14, h: 14 });
    see(l.text);
    see(l.more);
    l.twigs.forEach(see);
    l.groups.forEach(see);
  }
  const apart = (r: Box) => ({ x: Math.max(r.x - cx, cx - r.x - r.w, 0), y: Math.max(r.y - cy, cy - r.y - r.h, 0) });
  // first as wide as those beside the ring let it, then as high as those over and under it do
  let w = Math.min(most.w / 2, rx + CLEAR + 6);
  for (const r of rows) {
    const a = apart(r);
    if (a.y < ry * 0.9) w = Math.min(w, Math.max(rx * 0.9, a.x - 12));
  }
  let h = most.h / 2;
  for (const r of rows) {
    const a = apart(r);
    if (a.x < w) h = Math.min(h, Math.max(ry * 0.9, a.y - 8));
  }
  return { w: Math.floor(w * 2), h: Math.floor(h * 2) };
}
