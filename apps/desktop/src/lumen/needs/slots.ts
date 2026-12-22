// The rows a need's page gives its answer and its parts, of the three it has. The answer keeps the rows
// its words need; beside two or more parts and the asks it may keep two, and the parts take the row it
// leaves (the grid places them in order: the answer, the first part, the asks, the rest, the offer).

import type { BlockValue } from "../../lib/contract";
import { fitParts } from "../use/arrange";

/** Rows each shown part takes beside an answer of three rows, by how many there are. */
const ROWS: readonly (readonly number[])[] = [[], [3], [2, 1], [1, 1, 1]];
/** Beside an answer of two rows: the first part fills its column, the next take the row under the answer. */
const BESIDE_TWO: readonly (readonly number[])[] = [[], [3], [3, 1], [2, 1, 1]];
/** Parts that show one figure: beside a part with rows they take the shorter slot. */
const ONE_FIGURE: ReadonlySet<string> = new Set(["stat", "gauge"]);

/** How many lines a part's value holds, for the slot it gets: rows, items, steps or points; one else. */
export function linesOf(value: BlockValue | undefined): number {
  if (!value) return 0;
  return value.table?.rows.length ?? value.checklist?.items.length ?? value.timeline?.steps.length ?? value.items?.length ?? value.rows?.length ?? value.series?.length ?? 1;
}

/** What the answer's panel needs to show whole (its words and its head) and the page's grid. */
export type AnswerFit = { need: number; height: number; gap: number };

/** The answer's rows: two when its words fit them beside two or more parts and the asks (the side column
 *  then holds the asks first, so every part finds its place), else all three; three until measured. */
export function answerRows(fit: AnswerFit | null, page: { parts: number; asks: boolean }): 2 | 3 {
  if (!fit || page.parts < 2 || !page.asks || fit.height <= 0) return 3;
  const row = (fit.height - 2 * fit.gap) / 3;
  return fit.need <= 2 * row + fit.gap ? 2 : 3;
}

/** The order the shown parts stand in: as drawn, or, beside an answer of two rows, the parts with rows
 *  first and the most lines first, since the first slot is the tall one. Indexes into `kinds`. */
export function partOrder(kinds: readonly string[], answer: number, lines: readonly number[] = []): number[] {
  const order = kinds.map((_, n) => n);
  if (answer !== 2) return order;
  const small = (n: number) => Number(ONE_FIGURE.has(kinds[n]!));
  return order.sort((a, b) => small(a) - small(b) || (lines[b] ?? 0) - (lines[a] ?? 0));
}

/** Each shown part's rows, in their order: the taller slots go to parts with rows to show (a real model
 *  drew a budget's one figure first and its nine lines second, and the lines got one row). Beside an
 *  answer of two rows the slots go by place, the parts already in `partOrder`. */
export function rowsOf(kinds: readonly string[], answer: number): number[] {
  if (answer === 2 && kinds.length >= 2) return kinds.map((_, n) => BESIDE_TWO[kinds.length]?.[n] ?? 1);
  const sizes = [...(ROWS[kinds.length] ?? [])].sort((a, b) => b - a);
  const order = kinds.map((kind, n) => ({ n, small: ONE_FIGURE.has(kind) })).sort((a, b) => Number(a.small) - Number(b.small));
  const out: number[] = kinds.map(() => 1);
  order.forEach((o, i) => (out[o.n] = sizes[i] ?? 1));
  return out;
}

/** On the page a project was kept with, the rows each part with lines grows to: in order, as many as the
 *  stage has left (`maxRows` down to two) while every part still finds its place. A part that shows one
 *  figure, or that says its own rows, keeps them. Ids of the parts that grow, with their rows. */
export function keptRows(
  parts: readonly { id: string; span: number; rows?: number }[],
  lines: Readonly<Record<string, number>>,
  maxRows: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  let current = parts.map((p) => ({ ...p }));
  const base = fitParts(current, maxRows).spare.length;
  for (let i = 0; i < current.length; i++) {
    const part = current[i]!;
    if ((lines[part.id] ?? 0) <= 1 || part.rows) continue;
    for (let rows = maxRows; rows > 1; rows--) {
      const next = current.map((p, j) => (j === i ? { ...p, rows } : p));
      if (fitParts(next, maxRows).spare.length <= base) {
        current = next;
        out[part.id] = rows;
        break;
      }
    }
  }
  return out;
}
