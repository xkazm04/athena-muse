// The page's layout rule, one rule in one module (UI night, the critic's b2 and b4: "parts sized by their
// grid slot, not their content", the top cause twice, which the patches before it did not settle). Each
// part reports its intrinsic size: the width its content needs (a table's natural columns, a prose
// measure, a list's longest line), the narrowest it can be drawn, and the height of all its rows at each
// span of a short list. Then:
//   - each part takes the smallest span that holds its width, or a narrower one when that lets it share a
//     row and show more (the layouts are weighed, below); a part goes into the first row with room for
//     it, so parts whose widths fit side by side share a row (the director, z- pass: the flat's table
//     stacked under its estimate, 2 rows and "7 more" beside an empty half of the page);
//   - a row's leftover columns go to a part that hides rows there, so no card stands with slack beside
//     one that cuts; a graphic that reflows into any width (a collage, a map, a board) takes them else;
//   - no card is wider than its content needs, its padding with it;
//   - beside the docked panel the same rule holds in the width left, her words reaching their row's end
//     too (the ground there is a hole before the panel);
//   - the page's height is shared by need: every row its full height when all fit; else each row its
//     floor (a head and a line), then the parts that hide lines in reading order, then a graphic, which
//     gives way first (the wedding's timeline, 1 of 11 steps under its collage);
//   - of the layouts these allow, the page takes the one that hides the fewest lines, weighing the answer
//     double, a part drawn narrower than its width, and empty ground beside a part that cuts.
// Opened (L1), the frame is the row: a part takes its natural width up to the frame (needs.css).
// Pure: NeedStage measures the parts (useCompose) and draws what this answers.

import { EMPTY_COST, LEAD_WEIGHT, MIN_GAIN, NARROW_COST, NARROWEST, PART_MIN, SPANS, STRANDED } from "../theme/layout";

export { SPANS };

/** What one part reports of itself, measured with every line standing. */
export interface Sized {
  id: string;
  /** Px across its content needs, its padding with it; 0 when it could not be measured. */
  width: number;
  /** Px across it needs at least (its longest word, a table's narrowest columns); absent, 0. */
  min?: number;
  /** Px down the whole card needs with every line, at each of `SPANS` in their order, as wide as it is
   *  there: its own width, or the span's when that is narrower. */
  heights: readonly number[];
  /** The same, the card as wide as each span (widened past its own width); absent, `heights`. */
  wide?: readonly number[];
  /** Px it keeps while it can: its head and its first line. */
  floor: number;
  /** Px it keeps at least, when the floors overflow the page: its head and the line that says how many
   *  more it holds; 0 or absent, its floor. */
  least?: number;
  /** A graphic that reflows into any width and height: it takes the leftover of its row, and gives way
   *  first when the page is short. */
  fills?: boolean;
  /** It reads at a measure (prose): drawn wider, it is only emptier, so it keeps its width. */
  measure?: boolean;
  /** An overview: measured with its head above its graphic, as it is drawn given `BAND_MAX` or more;
   *  under that it is a band, its head beside the graphic (its `floor` measured so). */
  overview?: boolean;
  /** A timeline beside another part: its steps stand one under another, never across in a grid. */
  upright?: boolean;
}

/** The page the parts stand on. */
export interface Room {
  width: number;
  height: number;
  gap: number;
  /** Beside the docked panel: prose reaches its row's end too. */
  docked?: boolean;
}

/** Where one part stands: its span and row (from 0), the card's width and its height (as tall as it is,
 *  up to its row's share; a definite height, so lines that stepped aside come back when it grows),
 *  whether that height hides rows of its (they step aside, "N more"), and on a row's last card the px
 *  of the row left after it (the cards are drawn packed from the row's start, so a narrow card leaves no
 *  hole before the next; the rest of the row is the page's ground and the next row starts under it).
 *  The places come row by row, and in each row from its start: the order the page draws them in. */
export interface Spot {
  id: string;
  span: number;
  row: number;
  width: number;
  height: number;
  hides: boolean;
  rest: number;
}

/** The px across `span` columns of the room. */
export function spanWidth(span: number, room: Pick<Room, "width" | "gap">): number {
  const col = (room.width - 11 * room.gap) / 12;
  return col * span + (span - 1) * room.gap;
}

/** A part's height at `span` (widened: as wide as the span): measured at the listed spans; between them,
 *  the narrower one's, since a wider card is never taller. */
function heightAt(p: Sized, span: number, widened = false): number {
  const hs = (widened && p.wide) || p.heights;
  let h = hs[0] ?? 0;
  SPANS.forEach((s, i) => {
    if (s <= span) h = hs[i] ?? h;
  });
  return h;
}

/** The smallest span that holds `width`; the whole row when it was not measured. */
export function spanFor(width: number, room: Pick<Room, "width" | "gap">): number {
  if (!(width > 0)) return 12;
  return SPANS.find((s) => spanWidth(s, room) + 0.5 >= width) ?? 12;
}

/** The spans a part may take: its own first, then narrower ones down to the narrowest it reads at. */
function spansOf(p: Sized, room: Room): number[] {
  const own = spanFor(p.width, room);
  if (!(p.width > 0)) return [own];
  const least = Math.max(p.min ?? 0, Math.min(p.width, Math.max(PART_MIN, p.width * NARROWEST)));
  return [own, ...SPANS.filter((s) => s < own && spanWidth(s, room) + 0.5 >= least).reverse()];
}

interface Row {
  at: number[];
  spans: number[];
}

interface Laid {
  spots: Spot[];
  /** By part, in reading order: its full height where it stands, and the height it is given. */
  full: number[];
  given: number[];
  rows: { height: number; rest: number }[];
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** How many layouts are weighed at most: five parts of five spans each. */
const TRIES = 3125;

/** The page's places for `parts`, given in their reading order. */
export function compose(parts: readonly Sized[], room: Room): Spot[] {
  if (!parts.length) return [];
  const own = parts.map((p) => spanFor(p.width, room));
  const options = parts.map((p) => spansOf(p, room));
  let best = lay(parts, room, own);
  let least = weigh(parts, best, room);
  let tries = 0;
  const pick: number[] = options.map(() => 0);
  // every choice of spans, its own span first: a layout replaces the best only when it weighs less
  for (;;) {
    let k = 0;
    while (k < pick.length && pick[k] === options[k]!.length - 1) pick[k++] = 0;
    if (k === pick.length || ++tries > TRIES) break;
    pick[k]! += 1;
    const laid = lay(
      parts,
      room,
      pick.map((n, i) => options[i]![n]!),
    );
    const w = weigh(parts, laid, room);
    if (w < least - 0.5) {
      best = laid;
      least = w;
    }
  }
  return best.spots;
}

/** What a layout costs: the px of lines it hides (the answer's double; a graphic's at its own weight,
 *  since a board given less shows fewer of its lines: the dinners' board, 2 of 24 under the dinners), the
 *  px a part is drawn narrower than its width, the empty ground in a row while a part cuts, and a whole
 *  page when that ground strands its lines. */
function weigh(parts: readonly Sized[], laid: Laid, room: Room): number {
  let cost = stranded(laid.spots, room) ? room.height : 0;
  parts.forEach((p, i) => {
    const short = Math.max(0, laid.full[i]! - laid.given[i]!);
    cost += short * (i === 0 && !p.fills ? LEAD_WEIGHT : 1);
  });
  for (const s of laid.spots) {
    const p = parts.find((x) => x.id === s.id)!;
    if (!p.fills && p.width > 0) cost += Math.max(0, p.width - s.width) * NARROW_COST;
  }
  if (laid.spots.some((s) => s.hides)) for (const r of laid.rows) cost += (r.rest / room.width) * r.height * EMPTY_COST;
  // an upright timeline alone in its row stands beside nothing: the ground its steps leave is empty, so
  // it stands beside its neighbour when that hides no more (the mortgage's dated steps under its board,
  // across the stage, where m- had them beside it, the deadline seen at once; zm2-mort-small)
  if (parts.length > 1)
    for (const s of laid.spots) {
      const p = parts.find((x) => x.id === s.id)!;
      if (p.upright && laid.spots.filter((o) => o.row === s.row).length === 1) cost += Math.max(0, (room.width - p.width) / room.width) * s.height * EMPTY_COST;
    }
  return cost;
}

/** The parts laid out at `spans`: each in the first row with room for it, the leftover given, the height
 *  shared. */
function lay(parts: readonly Sized[], room: Room, spans: readonly number[]): Laid {
  const rows: Row[] = [];
  parts.forEach((_, i) => {
    const span = spans[i]!;
    const into = rows.find((r) => sum(r.spans) + span <= 12);
    if (into) {
      into.at.push(i);
      into.spans.push(span);
    } else rows.push({ at: [i], spans: [span] });
  });
  const widened = new Set<number>();
  // more columns only where they shorten the part by a line or more: prose keeps its measure however wide
  // its card
  const helps = (i: number, span: number, more: number) => heightAt(parts[i]!, span + more, true) <= heightAt(parts[i]!, span) - MIN_GAIN;
  // a graphic that reflows takes its row's leftover first
  for (const r of rows) {
    const left = 12 - sum(r.spans);
    const k = r.at.findIndex((i) => parts[i]!.fills);
    if (left > 0 && k >= 0) {
      r.spans[k]! += left;
      widened.add(r.at[k]!);
    }
  }
  let given = allot(parts, rows, room, widened);
  // then to the part that hides the most rows there, where more width shortens it: no slack beside a cut
  // (prose keeps its measure however wide its card, so it is not widened; the layouts weighed above
  // stand a part beside it instead); and a part that hides rows is drawn as wide as its span where that
  // shortens it (beside the docked panel, the wedding's eleven steps laid across the width left, not 1 of
  // 11 down a 489 px card)
  rows.forEach((r, n) => {
    const left = 12 - sum(r.spans);
    const deficit = (k: number) => heightAt(parts[r.at[k]!]!, r.spans[k]!, widened.has(r.at[k]!)) - given[n]!;
    r.at.forEach((i, k) => {
      if (deficit(k) > 0.5 && helps(i, r.spans[k]!, 0)) widened.add(i);
    });
    if (left <= 0) return;
    let best = -1;
    let most = 0;
    r.at.forEach((i, k) => {
      if (deficit(k) > most + 0.5 && helps(i, r.spans[k]!, left)) {
        most = deficit(k);
        best = k;
      }
    });
    if (best >= 0) {
      r.spans[best]! += left;
      widened.add(r.at[best]!);
    }
  });
  // every row ends at the stage's edge: what is left goes to its last card that does not read at a
  // measure, and each such card is as wide as its span (the critic, z- pass: holes beside the panel,
  // staircases of 734, 675 and 496 px, and at 1920 the 1366 layout in a corner); a table drawn wider
  // spreads its columns, a list its lines. Prose keeps its measure and its card (the café's 1864 px card
  // around 630 px of text): a row of prose alone leaves the rest the page's ground; beside the docked
  // panel it takes its row too, since the ground there is a hole before the panel (the flat's opened
  // page: her words at 634 px, 300 px empty before the panel)
  const reaches = (i: number) => !parts[i]!.measure || !!room.docked;
  for (const r of rows) {
    const k = r.at.map(reaches).lastIndexOf(true);
    const left = 12 - sum(r.spans);
    if (left > 0 && k >= 0) r.spans[k]! += left;
    for (const i of r.at) if (reaches(i)) widened.add(i);
  }
  given = allot(parts, rows, room, widened);
  const full: number[] = parts.map(() => 0);
  const mine: number[] = parts.map(() => 0);
  const spots: Spot[] = [];
  const out: Laid["rows"] = [];
  rows.forEach((r, n) => {
    const row = r.at.map((i, k) => {
      const p = parts[i]!;
      const span = r.spans[k]!;
      const across = spanWidth(span, room);
      const width = Math.floor(widened.has(i) || !(p.width > 0) ? across : Math.min(across, p.width));
      full[i] = heightAt(p, span, widened.has(i));
      mine[i] = Math.min(full[i]!, given[n]!);
      // as tall as it is, up to its row's share: a short card beside a tall one ends with what it holds
      return { id: p.id, span, row: n, width, height: Math.floor(mine[i]!), hides: full[i]! > given[n]! + 0.5, rest: 0 };
    });
    // the px a narrower card leaves go to the row's last card that reaches its end, so the row ends at
    // the stage's edge (the flat's table 20 px short of it beside her words at their measure)
    const k = r.at.map((i) => widened.has(i)).lastIndexOf(true);
    const slack = Math.floor(room.width - (sum(row.map((s) => s.width)) + room.gap * (row.length - 1))) - 2;
    if (k >= 0 && slack > 0) row[k]!.width += slack;
    // two px short of the row's end, so rounding never wraps the card itself
    const used = sum(row.map((s) => s.width)) + room.gap * (row.length - 1);
    row[row.length - 1]!.rest = Math.max(0, Math.floor(room.width - used) - 2);
    out.push({ height: given[n]!, rest: Math.max(0, room.width - used) });
    spots.push(...row);
  });
  return { spots, full, given: mine, rows: out };
}

/** Each row's height: its parts' full height when every row fits; else its floor, then what is left in
 *  reading order to the rows that hold lines, each up to its full height, and last to a row of graphics,
 *  which reflow into whatever is left. When the floors alone overflow the page, the last rows give way
 *  first, each down to its least (a head and "N more") whole: between its least and its floor a card
 *  shows no more than its least, and a list across the page given 3 px short of its floor stepped every
 *  line aside (UI night: the Spanish plan's six months). So a row that what is left cannot bring back to
 *  its floor gets none of it while another one shows more for it (the first page after the meeting, at
 *  1280 x 720: 81 px of nothing under three inns, over "7 more"). */
function allot(parts: readonly Sized[], rows: readonly Row[], room: Room, widened: ReadonlySet<number>): number[] {
  const full = rows.map((r) => Math.max(...r.at.map((i, k) => heightAt(parts[i]!, r.spans[k]!, widened.has(i)))));
  const room0 = room.height - room.gap * (rows.length - 1);
  if (sum(full) <= room0) return full;
  const floors = rows.map((r, n) => Math.min(full[n]!, Math.max(...r.at.map((i) => parts[i]!.floor))));
  const reads = [...floors];
  const least = rows.map((r, n) => Math.min(floors[n]!, Math.max(...r.at.map((i) => parts[i]!.least || parts[i]!.floor))));
  for (let n = rows.length - 1, over = sum(floors) - room0; n >= 0 && over > 0; n--) {
    over -= floors[n]! - least[n]!;
    floors[n] = least[n]!;
  }
  let left = room0 - sum(floors);
  const graphic = rows.map((r) => r.at.every((i) => parts[i]!.fills));
  const given = [...floors];
  // first to the rows that show more for it, then to whichever there are
  for (const any of [false, true])
    for (const last of [false, true]) {
      rows.forEach((_, n) => {
        if (graphic[n] !== last) return;
        const add = Math.max(0, Math.min(full[n]! - given[n]!, left));
        if (!any && given[n]! + add < reads[n]! - 0.5) return;
        left -= add;
        given[n]! += add;
      });
    }
  return given;
}

/** Whether a part shows "N more" while a row of the page leaves ground wider than `STRANDED` of the stage
 *  beside its cards: the lines a layout strands (the director, z- pass: the literature review's sources, 1
 *  row and "6 more" with the right third empty). */
export function stranded(spots: readonly Spot[], room: Pick<Room, "width" | "gap">): boolean {
  if (!spots.some((s) => s.hides)) return false;
  const rows = new Map<number, number>();
  for (const s of spots) rows.set(s.row, (rows.get(s.row) ?? -room.gap) + s.width + room.gap);
  return [...rows.values()].some((used) => room.width - used > room.width * STRANDED);
}
