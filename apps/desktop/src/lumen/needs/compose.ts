// The page's layout rule, one rule in one module (UI night, the critic's b2 and b4: "parts sized by their
// grid slot, not their content", the top cause twice, which the patches before it did not settle). Each
// part reports its intrinsic size: the width its content needs (a table's natural columns, a prose
// measure, a list's longest line) and the height of all its rows at each span of a short list. Then:
//   - each part takes the smallest span that holds its width, and the rows are packed in reading order;
//   - a row's leftover columns go to a part that hides rows there, so no card stands with slack beside
//     one that cuts; a graphic that reflows into any width (a collage, a map, a board) takes them else;
//   - no card is wider than its content needs, its padding with it;
//   - beside the docked panel, the parts stand one under another at the full width left, the first (the
//     answer) leading, never two half-width cards;
//   - the page's height is shared by need: every row its full height when all fit; else each row its
//     floor (a head and a line) and the rest in reading order, so the answer, first, keeps its lines.
// Opened (L1), the frame is the row: a part takes its natural width up to the frame (needs.css).
// Pure: NeedStage measures the parts (useCompose) and draws what this answers.

import { MIN_GAIN, SPANS } from "../theme/layout";

export { SPANS };

/** What one part reports of itself, measured with every line standing. */
export interface Sized {
  id: string;
  /** Px across its content needs, its padding with it; 0 when it could not be measured. */
  width: number;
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
  /** A graphic that reflows into any width: it takes the leftover of its row. */
  fills?: boolean;
}

/** The page the parts stand on. */
export interface Room {
  width: number;
  height: number;
  gap: number;
  /** Beside the docked panel: one part to a row. */
  docked?: boolean;
}

/** Where one part stands: its span and row (from 0), the card's width and its height (as tall as it is,
 *  up to its row's share; a definite height, so lines that stepped aside come back when it grows),
 *  whether that height hides rows of its (they step aside, "N more"), and on a row's last card the px
 *  of the row left after it (the cards are drawn packed from the row's start, so a narrow card leaves no
 *  hole before the next; the rest of the row is the page's ground and the next row starts under it). */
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

interface Row {
  at: number[];
  spans: number[];
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** The page's places for `parts`, in their reading order. */
export function compose(parts: readonly Sized[], room: Room): Spot[] {
  if (!parts.length) return [];
  // the spans, and the rows packed in reading order
  const rows: Row[] = [];
  parts.forEach((p, i) => {
    const span = room.docked ? 12 : spanFor(p.width, room);
    const last = rows[rows.length - 1];
    if (last && sum(last.spans) + span <= 12) {
      last.at.push(i);
      last.spans.push(span);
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
  // then to the part that hides the most rows there: no slack beside a cut
  rows.forEach((r, n) => {
    const left = 12 - sum(r.spans);
    if (left <= 0) return;
    let best = -1;
    let most = 0;
    r.at.forEach((i, k) => {
      const deficit = heightAt(parts[i]!, r.spans[k]!) - given[n]!;
      if (deficit > most + 0.5 && helps(i, r.spans[k]!, left)) {
        most = deficit;
        best = k;
      }
    });
    if (best < 0) return;
    r.spans[best]! += left;
    widened.add(r.at[best]!);
  });
  given = allot(parts, rows, room, widened);
  const out: Spot[] = [];
  rows.forEach((r, n) => {
    const row = r.at.map((i, k) => {
      const p = parts[i]!;
      const span = r.spans[k]!;
      const across = spanWidth(span, room);
      const width = Math.floor(widened.has(i) || !(p.width > 0) ? across : Math.min(across, p.width));
      const full = heightAt(p, span, widened.has(i));
      // as tall as it is, up to its row's share: a short card beside a tall one ends with what it holds
      return { id: p.id, span, row: n, width, height: Math.floor(Math.min(full, given[n]!)), hides: full > given[n]! + 0.5, rest: 0 };
    });
    // two px short of the row's end, so rounding never wraps the card itself
    const used = sum(row.map((s) => s.width)) + room.gap * (row.length - 1);
    row[row.length - 1]!.rest = Math.max(0, Math.floor(room.width - used) - 2);
    out.push(...row);
  });
  return out;
}

/** Each row's height: its parts' full height when every row fits; else its floor, and what is left in
 *  reading order, each row up to its full height. When the floors alone overflow the page, the last rows
 *  give way first, each down to its least (a head and "N more") whole: between its least and its floor a
 *  card shows no more than its least, and a list across the page given 3 px short of its floor stepped
 *  every line aside (UI night: the Spanish plan's six months). */
function allot(parts: readonly Sized[], rows: readonly Row[], room: Room, widened: ReadonlySet<number>): number[] {
  const full = rows.map((r) => Math.max(...r.at.map((i, k) => heightAt(parts[i]!, r.spans[k]!, widened.has(i)))));
  const room0 = room.height - room.gap * (rows.length - 1);
  if (sum(full) <= room0) return full;
  const floors = rows.map((r, n) => Math.min(full[n]!, Math.max(...r.at.map((i) => parts[i]!.floor))));
  const least = rows.map((r, n) => Math.min(floors[n]!, Math.max(...r.at.map((i) => parts[i]!.least || parts[i]!.floor))));
  for (let n = rows.length - 1, over = sum(floors) - room0; n >= 0 && over > 0; n--) {
    over -= floors[n]! - least[n]!;
    floors[n] = least[n]!;
  }
  let left = room0 - sum(floors);
  return floors.map((f, n) => {
    const add = Math.max(0, Math.min(full[n]! - f, left));
    left -= add;
    return f + add;
  });
}
