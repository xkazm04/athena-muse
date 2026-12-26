// The arithmetic of Think lab's canvas, apart from the page so a test can hold it: how high a card stands at
// a width, how the cards share the page, and the largest letters at which all of it fits. It knows each word
// only by its width (text.ts); fit.ts sets the page by it and holds it to what then stands there.
// Each figure here is a rule of the design, not a person's setting: none changes what is spent or decided.

import type { Text } from "./text";
import { linesOf } from "./text";

/** How close things stand and how much is said. Lengths in ems of the points' letters. */
interface Dress {
  /** A line, and the air between two points. */
  line: number;
  air: number;
  /** More of it over a named group, and over the ideas. */
  over: number;
  /** A card's edges, and the air under its name. */
  pad: readonly [side: number, top: number, bottom: number];
  head: number;
  /** A line of a card's name, against its letters; and the air between two cards. */
  name: number;
  gap: number;
  /** The sentence's parts, against the points. */
  part: number;
  /** The narrowest a card may stand: under it most names break over three lines. */
  narrow: number;
  /** Ideas are only counted. */
  counted: boolean;
  /** The groups inside a card lose their names. */
  bare: boolean;
}
const EASY: Dress = { line: 1.27, air: 0.34, over: 0.36, pad: [0.85, 0.72, 0.8], head: 0.3, name: 1.17, gap: 0.7, part: 1.5, narrow: 12, counted: false, bare: false };
/** Between the two, so that a page a little too full for the first does not stand at the last with room left:
 *  each takes a pixel more from every point at the smallest letters. */
const BETWEEN: readonly Dress[] = [
  { ...EASY, air: 0.25, over: 0.32, pad: [0.78, 0.62, 0.7], head: 0.24, part: 1.45, narrow: 11 },
  { ...EASY, line: 1.22, air: 0.18, over: 0.28, pad: [0.72, 0.54, 0.6], head: 0.2, part: 1.4, narrow: 10 },
  { ...EASY, line: 1.17, air: 0.17, over: 0.24, pad: [0.66, 0.47, 0.53], head: 0.16, part: 1.35, narrow: 9 },
];
const TIGHT: Dress = { line: 1.17, air: 0.08, over: 0.2, pad: [0.6, 0.4, 0.46], head: 0.12, name: 1.17, gap: 0.7, part: 1.35, narrow: 8.5, counted: false, bare: false };
/** The closest it goes: the height won here is width for the columns, so that names break over two lines and
 *  not over three. The dots alone tell the points apart. */
const PACKED: Dress = { line: 1.17, air: 0, over: 0.16, pad: [0.5, 0.25, 0.3], head: 0, name: 1.1, gap: 0.5, part: 1.2, narrow: 8.5, counted: true, bare: true };
const DRESSES: readonly Dress[] = [EASY, ...BETWEEN, TIGHT, { ...TIGHT, counted: true }, PACKED];

/** One way to set the canvas: `k` is the letter size as a multiple of the app's smallest one (12 px, 14 with
 *  large text), so it is never under it; `dress` is one of DRESSES. */
export interface Step {
  k: number;
  dress: number;
  /** More air between the points, in ems: what a large window gives a design that says little. */
  air?: number;
}
/** The largest letters, in multiples of the smallest, and the share of the canvas's height they grow with:
 *  past 30 px a name reads as a headline, and under 18 px a first hour looks lost on its window. */
const LARGEST = 2.5;
const LARGEST_LEAST = 1.5;
/** The air added between the points once the letters are at their largest, the most first. */
const AIRY = [0.9, 0.75, 0.6, 0.45, 0.3, 0.15];
const LETTERS_IN_HEIGHT = 26;
/** One step of letter size, in px: at whole and half pixels a browser draws letters as wide as they measure. */
const STRIDE = 0.5;

/** The steps a canvas of this height tries, richest first: the largest letters with air to spare, then
 *  without it; then smaller letters; then less air between the points; then ideas are only counted (`grouped`,
 *  the last step that still names the groups). Past it the drafts give way, then the panel, then the groups
 *  lose their names, and then a card says how many more it holds (fit.ts). */
export function stepsFor(height: number, floor: number): Step[] {
  const top = Math.min(LARGEST, Math.max(LARGEST_LEAST, height / LETTERS_IN_HEIGHT / floor));
  const n = Math.floor(((top - 1) * floor) / STRIDE + 1e-6);
  const largest = 1 + (n * STRIDE) / floor;
  return [...AIRY.map((air) => ({ k: largest, dress: 0, air })), ...Array.from({ length: n + 1 }, (_, i) => ({ k: 1 + ((n - i) * STRIDE) / floor, dress: 0 })), ...DRESSES.slice(1).map((_, i) => ({ k: 1, dress: i + 1 }))];
}
export const grouped = (steps: readonly Step[]): number => steps.length - 2;

/** Every length of the canvas at one step, in px; the sheet reads the same ones (`varsOf`). */
export interface Measures {
  em: number;
  /** Between two cards, and between the sentence's rule and the cards under it. */
  gap: number;
  rule: number;
  narrow: number;
  line: number;
  air: number;
  padSide: number;
  padTop: number;
  padBottom: number;
  title: number;
  titleLine: number;
  titleAfter: number;
  group: number;
  groupLine: number;
  /** Over a named group, and over the ideas. */
  before: number;
  /** A point's dot and the air after it. */
  dot: number;
  /** A card this much wider sets its points in one more column. */
  column: number;
  columnGap: number;
  /** A card across the page: the place of its name, and the air after it. */
  side: number;
  sideGap: number;
  part: number;
  partLine: number;
  partAfter: number;
  /** The person's sentence over a grid, and the least it is set in. */
  lead: number;
  leadLeast: number;
  counted: boolean;
  bare: boolean;
}
/** The air under the sentence's parts, against their letters: Arabic ones reach further under the line. */
const UNDER = 0.24;
const UNDER_ARABIC = 0.44;
/** `deep`: a part of the sentence is written in Arabic letters. */
export function measuresOf(step: Step, floor: number, deep = false): Measures {
  const d = DRESSES[step.dress]!;
  const em = floor * step.k;
  const airy = step.air ?? 0;
  // whole pixels, so every line stands as far from the next
  const px = (ems: number) => Math.round(ems * em);
  const group = Math.max(floor, em * 0.86);
  const part = em * d.part;
  return {
    em,
    gap: px(d.gap),
    rule: px(0.3),
    narrow: d.narrow * em,
    line: px(d.line),
    air: px(d.air + airy),
    padSide: px(d.pad[0]),
    padTop: px(d.pad[1]),
    padBottom: px(d.pad[2]),
    title: em * 1.2,
    titleLine: px(1.2 * d.name),
    titleAfter: px(d.head + airy / 2),
    group,
    groupLine: Math.round(group * 1.3),
    before: px(d.air + d.over + airy),
    dot: px(0.86),
    column: em * 14.5,
    columnGap: em * 1.4,
    side: em * 8.6,
    sideGap: em,
    part,
    partLine: Math.round(part * 1.15),
    partAfter: Math.round(part * (deep ? UNDER_ARABIC : UNDER)),
    lead: Math.max(floor * 2, em * 1.36),
    leadLeast: floor * 2,
    counted: d.counted,
    bare: d.bare,
  };
}

const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const most = (list: readonly number[]) => list.reduce((a, b) => Math.max(a, b), 0);

// ---------- a card ----------

/** What stands on a card, as text whose words are measured. */
export interface CardText {
  id: string;
  name: Text;
  groups: { name: Text | null; points: { id: string; text: Text }[] }[];
  ideas: Text[];
  /** Below all columns, across the page: its name stands beside its points. */
  across: boolean;
  /** The list of ideas that touch no area: nothing else would say them, so they are never only counted. */
  lone?: boolean;
}
/** Points a card does not show, by id. */
export type Hidden = ReadonlySet<string>;

interface Block {
  height: number;
  before: number;
}
/** Blocks in reading order set in `n` columns of equal height, as the page balances them: the least height
 *  at which they fit. The air over a block goes when it stands first in its column. */
export function inColumns(blocks: readonly Block[], n: number): number {
  const all = blocks.reduce((a, b, i) => a + b.height + (i ? b.before : 0), 0);
  if (n <= 1 || blocks.length < 2) return all;
  const fits = (height: number) => {
    let columns = 1;
    let used = 0;
    for (const b of blocks) {
      const next = used ? used + b.before + b.height : b.height;
      if (next <= height) used = next;
      else if (++columns > n) return false;
      else used = b.height;
    }
    return true;
  };
  // a browser starts from an even share of the whole, and only ever makes the columns longer
  let [low, high] = [Math.max(Math.ceil(all / n), Math.floor(most(blocks.map((b) => b.height)))), Math.ceil(all)];
  while (low < high) {
    const mid = (low + high) >> 1;
    if (fits(mid)) high = mid;
    else low = mid + 1;
  }
  return high;
}

/** What a name of so many lines costs the eye: two are read in one look, three are not. */
const costOf = (lines: number): number => (lines < 2 ? 0 : lines === 2 ? 1 : 6 * (lines - 2));

/** How high a card stands at `width`, in px, and what the lines of its names cost. */
export function cardAt(card: CardText, width: number, m: Measures, hidden: Hidden): { height: number; cost: number } {
  const body = width - 2 * m.padSide - (card.across ? m.side + m.sideGap : 0);
  const columns = Math.max(1, Math.floor((body + m.columnGap) / (m.column + m.columnGap)));
  const own = (body - m.columnGap * (columns - 1)) / columns;
  let cost = 0;
  const lines = (text: Text) => {
    const n = linesOf(text, (own - m.dot) / m.em);
    cost += costOf(n);
    return n * m.line;
  };
  const blocks: Block[] = [];
  let out = 0;
  for (const g of card.groups) {
    const shown = g.points.filter((p) => !hidden.has(p.id));
    out += g.points.length - shown.length;
    shown.forEach((p, i) => {
      const named = !i && g.name && !m.bare ? linesOf(g.name, own / m.group) * m.groupLine : 0;
      blocks.push({ height: named + lines(p.text), before: i || m.bare ? m.air : m.before });
    });
  }
  if (out) blocks.push({ height: m.line, before: m.air });
  const counted = m.counted && !card.lone;
  if (card.ideas.length && counted) blocks.push({ height: m.line, before: m.air });
  if (!counted) card.ideas.forEach((text, i) => blocks.push({ height: lines(text), before: i ? m.air : m.before }));
  const named = linesOf(card.name, (card.across ? m.side : width - 2 * m.padSide) / m.title);
  const title = named * m.titleLine;
  const height = inColumns(blocks, columns);
  return { height: m.padTop + (card.across ? Math.max(title, height) : title + (blocks.length ? m.titleAfter + height : 0)) + m.padBottom, cost: cost + costOf(named) };
}
export const cardHeight = (card: CardText, width: number, m: Measures, hidden: Hidden): number => cardAt(card, width, m, hidden).height;

/** How high a part of the sentence stands over its cards. */
export const partHeight = (words: Text, width: number, m: Measures): number => linesOf(words, width / m.part) * m.partLine + m.partAfter;

/** The head over a grid: the person's sentence, with the cards' letters, as large as it reads in two lines;
 *  one too long for that at any size gives way to the design's name. */
export function leadAt(said: Text, name: Text, width: number, m: Measures): { size: number; line: number; long: boolean; height: number } {
  let size = m.lead;
  while (size > m.leadLeast && linesOf(said, width / size) > 2) size = Math.max(m.leadLeast, size - STRIDE);
  const long = linesOf(said, width / size) > 2;
  if (long) size = m.lead;
  const line = Math.round(size * 1.22);
  return { size, line, long, height: linesOf(long ? name : said, width / size) * line };
}

// ---------- cards beside and under each other ----------

/** The height of cards standing on each other. */
export const stack = (heights: readonly number[], gap: number): number => (heights.length ? sum(heights) + gap * (heights.length - 1) : 0);

/** Deals `heights` in their order over `tracks` so that the tallest track is as short as it can be; answers
 *  how many cards each track takes. A column reads down its first track, then on to its next. */
export function deal(heights: readonly number[], tracks: number, gap: number): number[] {
  const n = heights.length;
  const t = Math.min(tracks, n);
  if (t <= 1) return n ? [n] : [];
  // tall[c][i]: the tallest track when the first i + 1 cards stand on c + 1 tracks; from[c][i]: where the last begins
  const tall: number[][] = [heights.map((_, i) => stack(heights.slice(0, i + 1), gap))];
  const from: number[][] = [heights.map(() => 0)];
  for (let c = 1; c < t; c++) {
    tall.push(heights.map(() => Infinity));
    from.push(heights.map(() => 0));
    for (let i = c; i < n; i++)
      for (let j = i; j >= c; j--) {
        const here = Math.max(tall[c - 1]![j - 1]!, stack(heights.slice(j, i + 1), gap));
        // of two equal deals the one that fills its first tracks wins
        if (here < tall[c]![i]!) {
          tall[c]![i] = here;
          from[c]![i] = j;
        }
      }
  }
  const out: number[] = [];
  for (let c = t - 1, i = n - 1; c >= 0; c--) {
    const j = c ? from[c]![i]! : 0;
    out.unshift(i - j + 1);
    i = j - 1;
  }
  return out;
}

/** The height of each track of a column dealt over `tracks`. */
export function dealt(heights: readonly number[], tracks: number, gap: number): number[] {
  let from = 0;
  return deal(heights, tracks, gap).map((n) => stack(heights.slice(from, (from += n)), gap));
}

/** Deals `n` tracks over cards that stand beside each other, by how much each holds. */
export function shares(holds: readonly number[], n: number): number[] {
  const out = holds.map(() => 1);
  for (let left = n - holds.length; left > 0 && holds.length; left--) {
    let at = 0;
    holds.forEach((h, i) => {
      if (h / out[i]! > holds[at]! / out[at]!) at = i;
    });
    out[at]! += 1;
  }
  return out;
}

// ---------- the ordered page ----------

/** What runs through everything stands across the page; two such cards share a row from this many ems each. */
const ACROSS = 30;
/** Cards across the page, dealt into rows. */
export function rowsAcross(n: number, width: number, m: Measures): number[] {
  const each = Math.max(1, Math.min(n, Math.floor((width + m.gap) / (ACROSS * m.em + m.gap))));
  return Array.from({ length: Math.ceil(n / each) }, (_, i) => Math.min(each, n - i * each));
}

/** The page of a lab with an order: how wide each part of the sentence stands, and on how many tracks its
 *  cards do. */
export interface OrderPlan {
  kind: "order";
  height: number;
  widths: number[];
  tracks: number[];
}
export interface Ordered {
  columns: CardText[][];
  parts: Text[];
  under: CardText[];
}

/** The widths tried for a part, in ems: finely while a line may gain a word, coarsely past two columns. */
const TRIED: readonly number[] = [...Array.from({ length: 78 }, (_, i) => 8 + i / 2), ...Array.from({ length: 40 }, (_, i) => 48 + i * 3)];

/** The lowest page for the cards under a sentence. The parts share the width by what they hold, so that no
 *  column runs on far below the others; of its own width each part gives its cards one track or several.
 *  With `keep` each part stays on that many tracks. With `within` a page that stands in that height is set
 *  for reading instead: the widths go where names would else break over three lines. */
export function planOrder(page: Ordered, width: number, m: Measures, hidden: Hidden, keep?: readonly number[], within?: number): OrderPlan | null {
  const { columns, parts, under } = page;
  const room = width - m.gap * (columns.length - 1);
  const widths = TRIED.map((w) => w * m.em).filter((w) => w <= room);
  const heads = parts.map((p) => widths.map((w) => partHeight(p, w, m)));
  // for each part, at each width: its lowest height, and the tracks that give it
  const ways: { height: number; tracks: number; cost: number }[][][] = [];
  const lows = columns.map((cards, c) => {
    ways.push([]);
    const counts = keep ? [Math.min(Math.max(1, cards.length), keep[c] ?? 1)] : Array.from({ length: Math.max(1, cards.length) }, (_, i) => i + 1);
    let last = { height: Infinity, tracks: 1 };
    return widths.map((w) => {
      let best = { height: Infinity, tracks: 1 };
      const own: { height: number; tracks: number; cost: number }[] = [];
      ways[c]!.push(own);
      for (const t of counts) {
        const each = (w - m.gap * (t - 1)) / t;
        if (each < m.narrow) break;
        const set = cards.map((card) => cardAt(card, each, m, hidden));
        const height = most(dealt(set.map((s) => s.height), t, m.gap));
        own.push({ height, tracks: t, cost: sum(set.map((s) => s.cost)) });
        if (height < best.height) best = { height, tracks: t };
      }
      // more room never needs more height: a wider part may always be set as a narrower one
      if (best.height < last.height) last = best;
      return last;
    });
  });
  /** The narrowest widths at which every part's head and cards stay under the two heights. */
  const narrowest = (head: number, cards: number): number[] | null => {
    const out: number[] = [];
    let used = 0;
    for (const [c, low] of lows.entries()) {
      const i = widths.findIndex((_, j) => low[j]!.height <= cards && heads[c]![j]! <= head);
      if (i < 0 || (used += widths[i]!) > room) return null;
      out.push(i);
    }
    return out;
  };
  const tall = [...new Set(lows.flatMap((l) => l.map((x) => x.height)).filter(Number.isFinite))].sort((a, b) => a - b);
  let from = 0;
  const rows = rowsAcross(under.length, width, m).map((n) => most(under.slice(from, (from += n)).map((card) => cardHeight(card, (width - m.gap * (n - 1)) / n, m, hidden))));
  const below = rows.length ? m.gap + stack(rows, m.gap) : 0;
  let best: OrderPlan | null = null;
  for (const head of new Set(heads.flat())) {
    let [low, high] = [0, tall.length - 1];
    if (high < 0 || !narrowest(head, tall[high]!)) continue;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (narrowest(head, tall[mid]!)) high = mid;
      else low = mid + 1;
    }
    const height = head + m.rule + tall[high]! + below;
    if (best && height >= best.height) continue;
    const at = narrowest(head, tall[high]!)!;
    // what is left of the width goes to every part by its share
    const given = at.map((i) => widths[i]!);
    const more = room / sum(given);
    best = { kind: "order", height, widths: given.map((w) => w * more), tracks: at.map((i, c) => lows[c]![i]!.tracks) };
  }
  if (!best || within === undefined || best.height > within) return best;

  // Of all the ways that stand in the height, the one whose names cost the eye least: the width is dealt out
  // part by part, in units of half an em, as a knapsack is packed.
  const unit = m.em / 2;
  const size = widths.map((w) => Math.round(w / unit));
  const all = Math.floor(room / unit);
  let least = Infinity;
  for (const head of new Set(heads.flat())) {
    const cards = within - head - m.rule - below;
    const at = columns.map((_, c) =>
      widths.map((_, j) => {
        if (heads[c]![j]! > head) return null;
        let way: { height: number; tracks: number; cost: number } | null = null;
        for (const w of ways[c]![j]!) if (w.height <= cards && (!way || w.cost < way.cost || (w.cost === way.cost && w.height < way.height))) way = w;
        return way && { ...way, cost: way.cost + costOf(Math.round((heads[c]![j]! - m.partAfter) / m.partLine)) };
      }),
    );
    // cost[c][r]: the least the first c parts cost in r units; from[c][r]: the width the last of them took
    let cost = new Float64Array(all + 1);
    const from: Int16Array[] = [];
    for (const own of at) {
      const next = new Float64Array(all + 1).fill(Infinity);
      const took = new Int16Array(all + 1).fill(-1);
      own.forEach((way, j) => {
        if (!way) return;
        for (let r = size[j]!; r <= all; r++) {
          const total = cost[r - size[j]!]! + way.cost;
          if (total < next[r]!) {
            next[r] = total;
            took[r] = j;
          }
        }
      });
      cost = next;
      from.push(took);
    }
    if (!(cost[all]! < least)) continue;
    // the narrowest that costs no more: what is left over goes to every part by its share
    let r = all;
    while (r > 0 && cost[r - 1]! <= cost[all]!) r--;
    const picks: number[] = [];
    for (let c = columns.length - 1; c >= 0; c--) {
      const j = from[c]![r]!;
      picks.unshift(j);
      r -= size[j]!;
    }
    const given = picks.map((j) => widths[j]!);
    const more = room / sum(given);
    const plan: OrderPlan = { kind: "order", height: 0, widths: given.map((w) => w * more), tracks: picks.map((j, c) => at[c]![j]!.tracks) };
    plan.height = orderHeight(page, plan, width, m, (card, w) => cardHeight(card, w, m, hidden));
    // a card given more width may set its points in one more column, and stand higher for it
    if (plan.height > within) continue;
    least = cost[all]!;
    best = plan;
  }
  return best;
}

/** How high a page stands by its plan when its cards change what they hold and keep their widths. */
export function orderHeight(page: Ordered, plan: OrderPlan, width: number, m: Measures, tall: (card: CardText, width: number) => number): number {
  const heads = page.parts.map((p, i) => partHeight(p, plan.widths[i]!, m));
  const cols = page.columns.map((cards, i) => {
    const t = plan.tracks[i]!;
    const each = (plan.widths[i]! - m.gap * (t - 1)) / t;
    return most(dealt(cards.map((card) => tall(card, each)), t, m.gap));
  });
  let from = 0;
  const rows = rowsAcross(page.under.length, width, m).map((n) => most(page.under.slice(from, (from += n)).map((card) => tall(card, (width - m.gap * (n - 1)) / n))));
  return most(heads) + m.rule + most(cols) + (rows.length ? m.gap + stack(rows, m.gap) : 0);
}

// ---------- the grid of the first hours ----------

/** A card alone on a wide canvas stays a card: at most this many ems wide. */
const WIDEST = 30;

export interface GridPlan {
  kind: "grid";
  height: number;
  /** The one count of cards across, as OrderPlan has one of tracks for each part. */
  tracks: number[];
  /** Each row's cards, by their widths. */
  rows: number[][];
}

const holdsOf = (card: CardText) => 1 + card.ideas.length + sum(card.groups.map((g) => g.points.length));

/** One way to set the grid, `n` across; null where a card would stand too narrow. A last row with room to
 *  spare is shared out by what its cards hold, so the grid has no hole in it. */
function gridOf(cards: readonly CardText[], n: number, width: number, m: Measures, hidden: Hidden): GridPlan | null {
  const each = Math.min((width - m.gap * (n - 1)) / n, WIDEST * m.em);
  if (each < m.narrow && n > 1) return null;
  const rows: number[][] = [];
  const heights: number[] = [];
  for (let i = 0; i < cards.length; i += n) {
    const row = cards.slice(i, i + n);
    const wide = (i ? shares(row.map(holdsOf), n) : row.map(() => 1)).map((t) => t * each + (t - 1) * m.gap);
    rows.push(wide);
    heights.push(most(row.map((card, j) => cardHeight(card, wide[j]!, m, hidden))));
  }
  return { kind: "grid", height: stack(heights, m.gap), tracks: [n], rows };
}

export function gridHeight(cards: readonly CardText[], plan: GridPlan, m: Measures, tall: (card: CardText, width: number) => number): number {
  let from = 0;
  return stack(plan.rows.map((row) => most(row.map((w) => tall(cards[from++]!, w)))), m.gap);
}

/** The best grid in `height`: of those that fit, the one that leaves no place open in its last row, then the
 *  lowest; when none does, the lowest. With `keep` it stays that many across. */
export function planGrid(cards: readonly CardText[], width: number, height: number, m: Measures, hidden: Hidden, keep?: readonly number[]): GridPlan | null {
  const counts = keep?.length ? [Math.min(keep[0]!, cards.length)] : cards.map((_, i) => i + 1);
  const open = (n: number) => (n >= cards.length ? 0 : (n - (cards.length % n)) % n);
  let best: GridPlan | null = null;
  for (const n of counts) {
    const one = gridOf(cards, n, width, m, hidden);
    if (!one) continue;
    const [a, b] = [one.height <= height, !!best && best.height <= height];
    if (!best || (a && !b) || (a === b && (a && open(n) !== open(best.tracks[0]!) ? open(n) < open(best.tracks[0]!) : one.height < best.height))) best = one;
  }
  return best;
}
