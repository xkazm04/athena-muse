// The words of one branch of the map, from its hub outwards, as pure arithmetic: what is seen of it in a given
// height, how large, and in which rows. What hangs on a decision stands behind it, a step further out. What has no
// room folds, the lightest first; no name is ever cut or set under the smallest letters.

import { piecesOf, type Measure, type Text } from "../text";
import { COUNT } from "./map.words";
import type { Limb, Twig } from "./mapScene";

/** Of the ordinary letters: a name by how much stands on it, a tie at the rim, an area's name, a group's, a text. */
export const LETTERS = { twig: [1, 1.12, 1.34], tie: 0.94, limb: 1.18, group: 0.95, text: 0.96 } as const;
export const WEIGHTS = { twig: [450, 540, 620], limb: 620, group: 450, text: 400, count: 450 } as const;
const LINE = 1.2;
const TEXT_LINE = 1.36;
/** Whole px of one line of names, and of one line of a text. */
export const lineOf = (size: number): number => Math.round(size * LINE);
export const textLineOf = (size: number): number => Math.round(size * TEXT_LINE);
/** Between two names, in letters; and between two where not all have room. */
const AIR = 0.32;
const SLIM = 0.16;
/** Steps out that are still told apart; what hangs further out stands on the last. */
const DEEP = 3;

/** From far only what matters, at rest every name, from near their texts too. */
export type Show = "few" | "names" | "texts";

/** Counts lines without laying anything out. One for each face the page is set in. */
export class Ink {
  private known = new Map<string, Text>();
  constructor(private measure: Measure) {}
  private text(words: string, weight: number): Text {
    const key = `${weight}:${words}`;
    let t = this.known.get(key);
    if (!t) this.known.set(key, (t = piecesOf(words, weight, this.measure)));
    return t;
  }
  /** How words fill `width`: their lines, and the widest of them in px. `tail`: px of what stays with the last word. */
  fill(words: string, weight: number, size: number, width: number, tail = 0): { lines: number; wide: number } {
    // half a px less: a browser rounds the other way now and then
    const room = Math.max(0.5, (width - 0.5) / size);
    let lines = 1;
    let used = 0;
    let wide = 0;
    const all = this.text(words, weight);
    all.forEach((p, i) => {
      const own = p.width + (i === all.length - 1 ? tail / size : 0);
      if (used && used + p.space + own > room) {
        wide = Math.max(wide, used);
        lines += 1;
        used = 0;
      } else if (used) used += p.space;
      used += own;
      for (; used > room; used -= room) {
        wide = room;
        lines += 1;
      }
    });
    return { lines, wide: Math.max(wide, used) * size };
  }
  /** The width words take when nothing breaks them. */
  wide(words: string, weight: number, size: number): number {
    return this.text(words, weight).reduce((n, p) => n + p.space + p.width, 0) * size;
  }
  /** A name line by line, with px kept free before its first line or after its last. A word wider than the room is left to
   *  the browser: then there is only one line to say. */
  split(words: string, weight: number, size: number, width: number, tail: { px: number; first: boolean }): { lines: string[]; wide: number } {
    const room = width - 0.5;
    const space = this.wide("a a", weight, size) - 2 * this.wide("a", weight, size);
    const lines: string[] = [];
    let used = tail.first ? tail.px : 0;
    let wide = 0;
    const all = words.split(/\s+/).filter(Boolean);
    let line: string[] = [];
    all.forEach((word, i) => {
      const own = this.wide(word, weight, size);
      const need = own + (!tail.first && i === all.length - 1 ? tail.px : 0);
      if (line.length && used + space + need > room) {
        lines.push(line.join(" "));
        wide = Math.max(wide, used);
        line = [];
        used = 0;
      }
      used += (line.length ? space : 0) + need;
      line.push(word);
    });
    lines.push(line.join(" "));
    wide = Math.max(wide, used);
    return { lines, wide: Math.min(width, Math.ceil(wide) + 1) };
  }
  /** The height and the width of words in a column. */
  said(words: string, weight: number, size: number, width: number, line = lineOf(size), tail = 0): { h: number; wide: number } {
    const { lines, wide } = this.fill(words, weight, size, width, tail);
    return { h: lines * line, wide: Math.min(width, Math.ceil(wide) + 1) };
  }
}

export interface Hand {
  ink: Ink;
  /** The letters of an ordinary name, and the smallest the app allows, in px. */
  size: number;
  floor: number;
}

/** What is meant right now: by its id how much, what the person asks about at this moment before what waits or has just
 *  come. What is not in it steps aside for it. `says`: the name shown at a place just now, where it is another. */
export interface Meant {
  of: ReadonlyMap<string, number>;
  says?: ReadonlyMap<string, string>;
  /** What the design stands on: put away only for what is asked about at this moment, and before that all else goes. */
  big?: ReadonlySet<string>;
}
export const NONE_MEANT: Meant = { of: new Map() };
/** What the person has written here themselves is meant this much, and more while they are at it. */
export const OWN = 1.7;
/** From here on it is what the person asks about at this moment, and not only what waits for them. */
export const ASKED = 2.3;
/** What is being written is never put away: whatever stands beside it gives way first, and where even that is not enough
 *  it takes what there is, and the rest of it is moved on in its field. */
export const WRITES = 4;
/** Px of as many whole lines as `room` holds, and of one at the least. */
export const linesIn = (room: number, line: number): number => Math.max(1, Math.floor((room + 0.5) / line)) * line;
/** What is being written, then what is on its way, before all else. */
const levelOf = (t: Pick<Twig, "id" | "of" | "mine">, { of }: Meant): number => (t.mine === "typed" ? WRITES : t.mine ? 3 : Math.max(of.get(t.id) ?? 0, of.get(t.of) ?? 0));
/** Something among `ids` is asked about at this moment. */
export const asksFor = (limb: Limb, ids: readonly string[], meant: Meant): boolean => limb.twigs.some((t) => levelOf(t, meant) >= ASKED && ids.includes(t.id));
/** A place kept free that nobody asks about: it takes no room. An area that would come keeps the room for what is in it. */
const idle = (t: Twig, meant: Meant): boolean => !!t.bud && !t.opens && !t.spare && !levelOf(t, meant);

/** A row where it stood: from where the words of its half begin outwards, in letters. */
export interface Slot {
  id: string;
  at: number;
  h: number;
  depth: number;
  up: string | null;
  /** Of a place kept free: what may come there. Who comes by one of these names takes it. */
  names?: readonly string[];
}
/** How a branch stood: so that only what has to move does when something comes, goes or is asked about. */
export interface Stands {
  kind: "up" | "down" | "both" | "side";
  down: readonly Slot[];
  up: readonly Slot[];
  /** Px from the inner edge of its cell to where its strands come together, how much it leans, and beside the middle from
   *  there to where its words begin. */
  shift: number;
  lean: number;
  from: number;
  /** Of a place kept for a branch: the names that may come there. */
  names?: readonly string[];
}

const least = (size: number, floor: number) => Math.max(size, floor);
/** Px of one step out. */
export const step = (size: number) => Math.round(size * 0.95);
/** The letters a twig is set in. */
export const weightOf = (t: Pick<Twig, "tier" | "bears">): number => WEIGHTS.twig[t.tier || (t.bears ? 1 : 0)];
export const lettersOf = (t: Pick<Twig, "tier" | "tie" | "bears">, size: number, floor: number) => ({ size: t.tie ? least(size * LETTERS.tie, floor) : size * LETTERS.twig[t.tier], weight: weightOf(t) });
export const textSize = (size: number, floor: number) => least(size * LETTERS.text, floor);
/** Px of the line under a name that carries much: how many rest on it. */
export const noteOf = (t: Pick<Twig, "rests">, size: number, floor: number): number => (t.rests ? Math.ceil(lineOf(textSize(size, floor))) : 0);
export const limbSize = (size: number, floor: number) => least(size * LETTERS.limb, floor);
export const groupSize = (size: number, floor: number) => least(size * LETTERS.group, floor);
/** Air between a name and how many it holds, in the letters of the number. */
const APART = 0.4;
/** What a number after a name takes of its line, in px. */
export const tailOf = (words: string, ink: Ink, size: number, floor: number): number => (words ? Math.ceil(textSize(size, floor) * APART + ink.wide(words, WEIGHTS.count, textSize(size, floor))) + 1 : 0);
/** The most that is ever said after an area's name: how many of its decisions, or how it leans on another area, which is
 *  two signs with a number each. */
export function tailOfLimb(holds: number, ink: Ink, size: number, floor: number): number {
  if (!holds) return 0;
  const signs = 2 * 13 + textSize(size, floor) * 0.35;
  return Math.max(tailOf(COUNT.of(holds, holds), ink, size, floor), signs + tailOf(`${holds}8`, ink, size, floor));
}

export interface Row {
  kind: "twig" | "group" | "more";
  id: string;
  h: number;
  wide: number;
  size: number;
  /** Air toward the row before it, on the hub's side. */
  air: number;
  open: boolean;
  depth: number;
  /** What it is seen to hang on. */
  up: string | null;
  /** It is being written, and is longer than what there is room for here. */
  cut?: boolean;
}
export interface Rows {
  rows: Row[];
  h: number;
  /** How far the words reach from their first column. */
  wide: number;
}

/** What of a branch is seen in a given height. */
export interface Crown {
  keep: ReadonlySet<string>;
  open: ReadonlySet<string>;
  /** Its groups are named. */
  named: boolean;
  hidden: Twig[];
  /** Its height with everything one after the other. */
  h: number;
  wide: number;
  loss: number;
  /** The rows of some of it from the hub outwards. `up`: a group's name stands over what it names, so on a branch that
   *  grows up it comes after it. */
  rows: (of: ReadonlySet<string>, up: boolean, last: boolean) => Rows;
  /** A branch that stood already: its rows as they are now, and how far they begin before where they began. `short`: px
   *  that what is being written there lacks, down or up of the name. */
  settled?: { down: Rows; up: Rows; before: number; short: { px: number; half: 0 | 1 } | null };
}

const NOTHING: ReadonlySet<string> = new Set();

export function crownOf(limb: Limb, hand: Hand, width: number, budget: number, show: Show, meant: Meant = NONE_MEANT): Crown {
  const { size, ink, floor } = hand;
  const line = lineOf(size);
  let air = size * AIR;
  const ind = step(size);
  const byId = new Map(limb.twigs.map((t) => [t.id, t]));
  const letters = groupSize(size, floor);
  const head = lineOf(letters);
  const heights = new Map<string, { h: number; wide: number; cut?: boolean }>();
  const tall = (t: Twig, depth: number, open: boolean) => {
    const key = `${t.id}:${depth}:${open}`;
    let one = heights.get(key);
    if (!one) {
      const w = Math.max(60, width - depth * ind);
      const { size: s, weight } = lettersOf(t, size, floor);
      const tail = t.folds ? tailOf(COUNT.comes(t.folds), ink, size, floor) : 0;
      const names = [...(t.bud ? [] : [t.name]), ...(t.names ?? [])].map((n) => ink.said(n, weight, s, w, lineOf(s), tail));
      one = { h: Math.max(line, ...names.map((n) => n.h)) + noteOf(t, size, floor), wide: Math.max(0, ...names.map((n) => n.wide)) };
      if (levelOf(t, meant) >= WRITES && one.h > budget) one = { ...one, h: linesIn(budget, lineOf(s)), cut: true };
      if (open && t.text) {
        const text = ink.said(t.text, WEIGHTS.text, textSize(size, floor), w, textLineOf(textSize(size, floor)));
        one = { h: one.h + 2 + text.h, wide: Math.max(one.wide, text.wide) };
      }
      heights.set(key, one);
    }
    return one;
  };
  const stack = (keep: ReadonlySet<string>, open: ReadonlySet<string>, named: boolean, up: boolean, more: boolean): Rows => {
    const out: Row[] = [];
    const depth = new Map<string, number>();
    const rowOf = (t: Twig): Row => {
      let to = t.up;
      while (to && !keep.has(to)) to = byId.get(to)?.up ?? null;
      const d = to ? Math.min((depth.get(to) ?? 0) + 1, DEEP) : 0;
      depth.set(t.id, d);
      const { h, wide, cut } = tall(t, d, open.has(t.id));
      return { kind: "twig", id: t.id, h, wide: wide + d * ind, size: lettersOf(t, size, floor).size, air, open: open.has(t.id), depth: d, up: to, ...(cut ? { cut } : {}) };
    };
    let i = 0;
    while (i < limb.twigs.length) {
      const { group } = limb.twigs[i]!;
      const own: Row[] = [];
      for (; i < limb.twigs.length && limb.twigs[i]!.group === group; i++) if (keep.has(limb.twigs[i]!.id)) own.push(rowOf(limb.twigs[i]!));
      if (!own.length) continue;
      // what hangs on the one before it stands close to it; after all of that a new one begins
      own.forEach((r, n) => n && (r.air = r.depth > own[n - 1]!.depth ? air * 0.55 : r.depth === 0 && own[n - 1]!.depth > 0 ? air * 1.7 : air * (r.depth ? 0.7 : 1)));
      const title: Row | null = named && group ? { kind: "group", id: group, h: head, wide: ink.wide(group, WEIGHTS.group, letters), size: letters, air: air * 1.7, open: false, depth: 0, up: null } : null;
      if (!title) {
        if (named && out.length) own[0]!.air = air * 2;
        out.push(...own);
      } else if (up) {
        own[0]!.air = air * (out.length ? 1.9 : 1);
        out.push(...own, { ...title, air: air * 0.45 });
      } else {
        own[0]!.air = air * 0.45;
        out.push(title, ...own);
      }
    }
    if (more) out.push({ kind: "more", id: "more", h: line, wide: size * 4.5, size, air, open: false, depth: 0, up: null });
    if (out.length) out[0]!.air = 0;
    return { rows: out, h: out.reduce((n, r) => n + r.air + r.h, 0), wide: Math.max(0, ...out.map((r) => r.wide)) };
  };
  /** How many it holds stands beside its name: so it does for an area, and not for a decision. */
  const numbered = limb.holds > 0;
  const done = (keep: ReadonlySet<string>, open: ReadonlySet<string>, named: boolean, loss: number): Crown => {
    const hidden = limb.twigs.filter((t) => !keep.has(t.id));
    // places kept free are not counted: nothing stands there yet; and where not one line has room, or what is meant
    // needs it, the number beside the area's name says it alone
    const first = limb.twigs.some((t) => keep.has(t.id) && levelOf(t, meant) >= (numbered ? OWN : WRITES));
    const more = !limb.shut && hidden.some((t) => !t.bud) && budget >= line && !(first && stack(keep, open, named, false, true).h > budget);
    const { h, wide } = stack(keep, open, named, false, more);
    return { keep, open, named, hidden, h, wide, loss, rows: (of, up, last) => stack(of, open, named, up, last && more) };
  };
  // while its place is looked for, the places kept free count: later they take room only when they are asked about
  const live = budget === Infinity ? limb.twigs : limb.twigs.filter((t) => !idle(t, meant));
  const all: ReadonlySet<string> = limb.shut ? NOTHING : new Set((show === "few" ? live.filter((t) => t.tier === 2 || t.want >= 3000 || levelOf(t, meant)) : live).map((t) => t.id));
  if (!all.size) return done(NOTHING, NOTHING, false, 0);
  const grouped = limb.twigs.some((t) => t.group);
  const some = all.size < live.length;
  const sooner = [...live].sort((a, b) => levelOf(b, meant) - levelOf(a, meant) || b.want - a.want);
  const full = stack(all, NOTHING, grouped, false, some);
  if (full.h <= budget) {
    if (show !== "texts") return done(all, NOTHING, grouped, 0);
    // and as many texts as there is room for, those of the heavy ones first
    const open = new Set<string>();
    let left = budget - full.h;
    let shut = 0;
    for (const t of sooner) {
      if (!t.text || !all.has(t.id)) continue;
      const row = full.rows.find((r) => r.id === t.id)!;
      const need = tall(t, row.depth, true).h - row.h;
      if (need > left) {
        shut += 1;
        continue;
      }
      left -= need;
      open.add(t.id);
    }
    return done(all, open, grouped, shut * 0.3);
  }
  if (grouped && stack(all, NOTHING, false, false, some).h <= budget) return done(all, NOTHING, false, 0.2);
  // before a name folds, all of them stand closer
  air = size * SLIM;
  if (stack(all, NOTHING, false, false, some).h <= budget) return done(all, NOTHING, false, 0.3);
  // not all have room: the lightest fold
  /** It goes before the line that counts the others, when there is not room for both. Where no number stands beside the
   *  name, that line says it for what is meant, with its sign. */
  const before = (t: Twig, h: number) => levelOf(t, meant) >= WRITES || (levelOf(t, meant) > 0 && h <= budget && (numbered || all.size === 1));
  const keep = new Set<string>();
  let used = line + air;
  for (const t of sooner) {
    if (!all.has(t.id)) continue;
    const { h } = tall(t, 0, false);
    if (used + h + air * 0.7 > budget && (keep.size || !before(t, h))) continue;
    used += h + air * 0.7;
    keep.add(t.id);
  }
  // names further out have less room and may take a line more
  for (const t of [...sooner].reverse()) {
    if (!keep.size || stack(keep, NOTHING, false, false, true).h <= budget) break;
    // not even one may have room beside the count
    if (keep.size === 1 && before(t, tall(t, 0, false).h)) break;
    keep.delete(t.id);
  }
  return done(keep, NOTHING, false, lossOf(sooner.filter((t) => !keep.has(t.id)), meant));
}

/** How much is lost by what is folded: how many, and more for what the design stands on and for what is meant. */
const lossOf = (hidden: readonly Twig[], meant: Meant): number => hidden.reduce((n, t) => (t.bud ? n + (t.spare ? 0.8 : 0) : n + 1 + (t.tier === 2 ? 5 : 0) + (t.want >= 30000 ? 5 : 0) + (levelOf(t, meant) ? 4 : 0)), 0);

/** The rows of a branch as they are kept. */
export const slotsOf = ({ rows }: Rows, size: number, twigs: readonly Twig[]): Slot[] => {
  const of = new Map(twigs.map((t) => [t.id, t]));
  let away = 0;
  return rows.flatMap((r): Slot[] => {
    const at = away + r.air;
    away = at + r.h;
    const names = of.get(r.id)?.bud ? of.get(r.id)!.names : undefined;
    return r.kind === "twig" ? [{ id: r.id, at: at / size, h: r.h / size, depth: r.depth, up: r.up, ...(names ? { names } : {}) }] : [];
  });
};

interface Put {
  t: Twig;
  at: number;
  h: number;
  wide: number;
  size: number;
  depth: number;
  up: string | null;
  /** It stood there: what stood beside it may be as near as it was. */
  stood?: boolean;
  /** Px it lacks: it is being written, and there is no more room. */
  lacks?: number;
}

/** Px that what is being written on a branch takes, all of its lines and one that counts the others; 0 where nobody
 *  writes. `width`: what a row has so far out. */
export function writtenOf(limb: Limb, { size, ink, floor }: Hand, had: Stands | null, width: (at: number) => number, meant: Meant): number {
  const t = limb.twigs.find((x) => levelOf(x, meant) >= WRITES);
  if (!t) return 0;
  const { size: s, weight } = lettersOf(t, size, floor);
  const row = had && [...had.down, ...had.up].find((x) => x.id === t.id);
  const w = Math.max(60, width((row?.at ?? 0) * size) - (row?.depth ?? (t.up ? 1 : 0)) * step(size));
  return Math.max(lineOf(size), ink.said(t.name, weight, s, w, lineOf(s)).h) + noteOf(t, size, floor) + (limb.twigs.some((x) => x !== t && !x.bud) ? lineOf(size) + size * SLIM : 0);
}

/** Px that what is meant on a branch takes at the least, with the line that counts the others; `from`: as much as that. */
export function mustOf(limb: Limb, { size, ink, floor }: Hand, width: number, meant: Meant, from = 0): number {
  if (limb.shut) return 0;
  const those = limb.twigs.filter((t) => (t.opens && !from) || levelOf(t, meant) > from);
  if (!those.length) return 0;
  const tall = (t: Twig) => {
    const { size: s, weight } = lettersOf(t, size, floor);
    const name = meant.says?.get(t.id) ?? (t.bud ? (t.names?.[1] ?? "") : t.name);
    return Math.max(lineOf(size), ink.said(name, weight, s, Math.max(60, width), lineOf(s), 0).h) + noteOf(t, size, floor);
  };
  return those.reduce((n, t) => n + tall(t) + size * SLIM, those.length < limb.twigs.length ? lineOf(size) : 0);
}

/** Px a branch takes that stood already: what it had, and a row more for each that is meant and has none there. `own`: how
 *  much of it is for what the person wrote or asks about, for which others may step aside. */
export function needs(limb: Limb, { size, ink, floor }: Hand, had: Stands, meant: Meant, width = Infinity): { down: number; up: number; own: number } {
  const here = new Map(limb.twigs.map((t) => [t.id, t]));
  const all = [...had.down, ...had.up];
  const stood = new Set(all.map((s) => s.id));
  // what the person wrote stands there whole, on two lines where it takes them; for what else comes a line is asked
  const tall = (t: Twig) => {
    const { size: s, weight } = lettersOf(t, size, floor);
    return Math.max(lineOf(size), width < Infinity && levelOf(t, meant) >= OWN ? ink.said(meant.says?.get(t.id) ?? t.name, weight, s, Math.max(60, width), lineOf(s), 0).h : 0) + size * SLIM;
  };
  // it stands there already, and takes a line more since
  const grown = width < Infinity ? all.reduce((n, s) => n + (here.has(s.id) && levelOf(here.get(s.id)!, meant) >= OWN ? Math.max(0, tall(here.get(s.id)!) - size * SLIM - s.h * size) : 0), 0) : 0;
  const comers = limb.shut ? [] : limb.twigs.filter((t) => !stood.has(t.id) && !idle(t, meant) && levelOf(t, meant));
  const come = comers.reduce((n, t) => n + tall(t), 0);
  const free = all.filter((s) => !here.has(s.id)).reduce((n, s) => n + s.h * size, 0);
  const end = (list: readonly Slot[]) => list.reduce((n, s) => Math.max(n, (s.at + s.h) * size), 0);
  const more = limb.twigs.some((t) => !t.bud && !stood.has(t.id)) ? lineOf(size) : 0;
  return { down: end(had.down) + more + Math.max(0, come + grown - free), up: end(had.up), own: grown + comers.reduce((n, t) => n + (levelOf(t, meant) >= OWN ? tall(t) : 0), 0) };
}

/** A branch that stood already. What is still there keeps its row. What comes takes the row that was kept for it, one
 *  behind what it rests on, or one at the outer end. What is meant and finds no room takes the row of the lightest that
 *  is not. `room`: for each half from where to where its words may go, from where they begin; `width`: what a row has
 *  there. */
export function settle(limb: Limb, hand: Hand, had: Stands, room: { down: readonly [number, number]; up: readonly [number, number] }, width: (at: number) => number, meant: Meant): Crown {
  const { size, ink, floor } = hand;
  const line = lineOf(size);
  const ind = step(size);
  const [ample, slim] = [size * AIR, size * SLIM];
  const level = (t: Twig) => levelOf(t, meant);
  const measured = (t: Twig, depth: number, at: number) => {
    // one that only comes because it is meant stands in ordinary letters
    const { size: s, weight } = lettersOf(t, size, floor);
    const tail = t.folds ? tailOf(COUNT.comes(t.folds), ink, size, floor) : 0;
    const says = meant.says?.get(t.id);
    const names = says ? [says] : t.bud ? [t.names?.[0] ?? ""] : [t.name, ...(t.names ?? [])];
    const fill = (from: number) => names.map((n) => ink.said(n, weight, s, Math.max(60, width(from) - depth * ind), lineOf(s), tail));
    let all = fill(at);
    // one of several lines leans out with its middle, and not with its first line
    const more = Math.max(...all.map((n) => n.h)) - line;
    if (more > 0) all = fill(at + more / 2);
    return { h: Math.max(line, ...all.map((n) => n.h)) + noteOf(t, size, floor), wide: Math.max(0, ...all.map((n) => n.wide)), size: s };
  };
  const two = had.kind === "both";
  const run = (more: boolean) => {
    const left = new Map(limb.twigs.filter((t) => !limb.shut && !idle(t, meant)).map((t) => [t.id, t]));
    const rows: [Put[], Put[]] = [[], []];
    const lo = [room.down[0], room.up[0]] as const;
    const hi = [room.down[1] - (more ? line + slim : 0), two ? room.up[1] : -1] as const;
    const hidden: Twig[] = [];
    const lightest = (a: Put, b: Put) => level(a.t) - level(b.t) || a.t.want - b.t.want;
    // ---------- who stood there, and who comes for a place that was kept ----------
    const slots = ([had.down, had.up] as const).flatMap((list, half) => list.map((s) => ({ s, half })));
    const seat = (t: Twig, half: number, s: Slot) => {
      left.delete(t.id);
      rows[half as 0 | 1].push({ t, at: s.at * size, ...measured(t, s.depth, s.at * size), depth: s.depth, up: s.up, stood: t.id === s.id });
    };
    const open = slots.filter(({ s, half }) => {
      const t = left.get(s.id);
      if (t) seat(t, half, s);
      return !t;
    });
    for (const { s, half } of open) {
      const t = [...left.values()].find((x) => !x.bud && (s.names?.includes(x.name) || (s.id.startsWith("spare:") && (x.mine || levelOf(x, meant) > 0))));
      if (t) seat(t, half, s);
    }
    /** Rows that overlap, or reach too far, move as little as they must; the lightest goes when there is no room for all. */
    const fit = (half: 0 | 1) => {
      const list = rows[half].sort((a, b) => a.at - b.at);
      /** One that has moved out on a branch that leans has less width there, and may need a line more. */
      const grown = () => list.filter((r) => { const m = measured(r.t, r.depth, r.at); return m.h > r.h + 0.5 && Object.assign(r, m); }).length > 0;
      for (;;) {
        let last: Put | null = null;
        for (const r of list) {
          r.at = Math.max(r.at, last ? last.at + last.h + (last.stood && r.stood ? 0 : slim) : lo[half]);
          last = r;
        }
        let limit = hi[half];
        for (let i = list.length - 1; i >= 0; i--) {
          const r = list[i]!;
          if (r.at + r.h <= limit) break;
          r.at = limit - r.h;
          limit = r.at - (r.stood && list[i - 1]?.stood ? 0 : slim);
        }
        if (!list.length || (list[0]!.at >= lo[half] - 0.5 && list[list.length - 1]!.at + list[list.length - 1]!.h <= hi[half] + 0.5)) {
          if (grown()) continue;
          return;
        }
        const out = [...list].reverse().reduce((a, b) => (lightest(b, a) < 0 ? b : a));
        if (level(out.t) >= WRITES) {
          // it alone is left, and takes what there is
          const all = out.h;
          out.at = lo[half];
          out.h = linesIn(hi[half] - lo[half], lineOf(out.size));
          out.lacks = Math.max(0, all - out.h);
          return;
        }
        list.splice(list.indexOf(out), 1);
        hidden.push(out.t);
      }
    };
    fit(0);
    if (two) fit(1);
    // ---------- who comes ----------
    const halves: (0 | 1)[] = two ? [0, 1] : [0];
    const endOf = (half: 0 | 1) => (rows[half].length ? rows[half][rows[half].length - 1]!.at + rows[half][rows[half].length - 1]!.h : lo[half]);
    /** Between row `i` - 1 and row `i`. */
    const gap = (half: 0 | 1, i: number, without = 0) => {
      const [a, b] = [rows[half][i - 1], rows[half][i + without]];
      return { from: a ? a.at + a.h + slim : lo[half], to: b ? b.at - slim : hi[half], first: !a };
    };
    const put = (t: Twig, half: 0 | 1, i: number, depth: number, up: string | null, without = 0): boolean => {
      const { from, to, first } = gap(half, i, without);
      const m = measured(t, depth, from);
      if (from + m.h > to + 0.5) return false;
      const at = first ? from : Math.min(from + ample - slim, to - m.h);
      for (const x of rows[half].splice(i, without, { t, at, ...m, depth, up })) hidden.push(x.t);
      return true;
    };
    const comes = (t: Twig): boolean => {
      for (const half of halves) {
        const i = t.up === null ? -1 : rows[half].findIndex((r) => r.t.id === t.up);
        if (i < 0) continue;
        const { depth } = rows[half][i]!;
        let end = i + 1;
        while (rows[half][end] && rows[half][end]!.depth > depth) end++;
        if (put(t, half, end, Math.min(depth + 1, DEEP), t.up)) return true;
      }
      for (const half of [...halves].sort((a, b) => hi[b] - endOf(b) - (hi[a] - endOf(a)))) if (put(t, half, rows[half].length, 0, null)) return true;
      for (const half of halves) for (let i = rows[half].length - 1; i >= 0; i--) if (put(t, half, i, 0, null)) return true;
      const own = level(t);
      if (!own) return false;
      // the others stand closer
      for (const half of halves) {
        const m = measured(t, 0, endOf(half));
        if (rows[half].reduce((n, r) => n + r.h + slim, m.h) > hi[half] - lo[half]) continue;
        rows[half].push({ t, at: hi[half] - m.h, ...m, depth: 0, up: null });
        fit(half);
        return true;
      }
      // the lightest that is not meant steps aside; where its row is too low the others move by what is missing, and only
      // where that is not enough the next lightest goes too: what carries much is the last to go
      const [goes] = halves.flatMap((half) => rows[half].filter((r) => level(r.t) < own).map((r) => ({ half, r }))).sort((a, b) => lightest(a.r, b.r));
      if (goes) {
        const list = rows[goes.half];
        if (put(t, goes.half, list.indexOf(goes.r), 0, null, 1)) return true;
        list.push({ t, at: goes.r.at, ...measured(t, 0, goes.r.at), depth: 0, up: null });
        fit(goes.half);
        return true;
      }
      if (own < WRITES) return false;
      const wider = halves.reduce((a, b) => (hi[b] - lo[b] > hi[a] - lo[a] ? b : a));
      rows[wider].push({ t, at: lo[wider], ...measured(t, 0, lo[wider]), depth: 0, up: null });
      fit(wider);
      return true;
    };
    for (const t of [...left.values()].sort((a, b) => level(b) - level(a) || b.want - a.want)) if (!comes(t)) hidden.push(t);
    return { rows, hidden };
  };
  const short = ({ rows }: { rows: readonly Put[][] }) => rows.flatMap((list, half) => list.flatMap((r) => (r.lacks ? [{ px: r.lacks, half: half as 0 | 1 }] : [])))[0] ?? null;
  let made = run(false);
  let more = !limb.shut && made.hidden.some((t) => !t.bud) && room.down[1] - room.down[0] >= line;
  if (more) {
    const counts = run(true);
    // the line that counts the others gives way to what is being written: the number beside the area's name says it too
    more = (short(counts)?.px ?? 0) <= (short(made)?.px ?? 0);
    if (more) made = counts;
  }
  const before = Math.max(0, -(made.rows[0][0]?.at ?? 0));
  const rowsOf = (list: readonly Put[], last: boolean): Rows => {
    let end = -before;
    const rows = list.map((r): Row => {
      const air = r.at - end;
      end = r.at + r.h;
      return { kind: "twig", id: r.t.id, h: r.h, wide: r.wide + r.depth * ind, size: r.size, air, open: false, depth: r.depth, up: r.up, ...(r.lacks ? { cut: true } : {}) };
    });
    if (last) rows.push({ kind: "more", id: "more", h: line, wide: size * 4.5, size, air: rows.length ? slim : 0, open: false, depth: 0, up: null });
    return { rows, h: rows.reduce((n, r) => n + r.air + r.h, 0), wide: Math.max(0, ...rows.map((r) => r.wide)) };
  };
  const [down, up] = [rowsOf(made.rows[0], more), rowsOf(made.rows[1], false)];
  const keep = new Set(made.rows.flatMap((list) => list.map((r) => r.t.id)));
  return { keep, open: NOTHING, named: false, hidden: limb.twigs.filter((t) => !keep.has(t.id)), h: down.h + up.h, wide: Math.max(down.wide, up.wide), loss: limb.shut ? 0 : lossOf(limb.twigs.filter((t) => !keep.has(t.id) && !idle(t, meant)), meant), rows: () => down, settled: { down, up, before, short: short(made) } };
}

/** Two halves of a branch that spreads both ways from its hub, what hangs together never parted: first down, then
 *  up. `was`: where the upper half began before; it still does as long as neither half is much taller. */
export function halves(crown: Crown, was: string | null): { down: Rows; up: Rows; first: string | null } {
  const whole = crown.rows(crown.keep, false, false).rows.filter((r) => r.kind === "twig");
  const roots = whole.filter((r) => r.depth === 0);
  const cut = (at: number) => {
    const down = new Set<string>();
    const up = new Set<string>();
    let n = -1;
    for (const r of whole) {
      if (r.depth === 0) n += 1;
      (n < at ? down : up).add(r.id);
    }
    return { down: crown.rows(down, false, true), up: crown.rows(up, true, false), first: roots[at]?.id ?? null };
  };
  const uneven = (c: { down: Rows; up: Rows }) => Math.abs(c.down.h - c.up.h);
  const old = was === null ? -1 : roots.findIndex((r) => r.id === was);
  if (old > 0) {
    const same = cut(old);
    if (uneven(same) <= Math.max(120, crown.h * 0.3)) return same;
  }
  let best = cut(roots.length);
  for (let at = roots.length - 1; at > 0; at--) {
    const one = cut(at);
    if (uneven(one) >= uneven(best)) break;
    best = one;
  }
  return best;
}
