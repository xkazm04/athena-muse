// The places a need's page gives its parts, of the grid's three rows. The page only informs (COMPOSITION.md
// 3): her words and her questions are on the decision panel over it, so the parts take the whole grid;
// the overview, when there is one, is the first part, two rows across, and the others share the row left.

import type { BlockValue } from "../../lib/contract";
import { fitParts } from "../use/arrange";

/** Parts that show one figure: beside a part with rows they take the narrower place. */
const ONE_FIGURE: ReadonlySet<string> = new Set(["stat", "gauge"]);
/** The kind of the part that opens the page with the whole of it (the overview package's). */
export const OVERVIEW = "overview";

/** How many lines a part's value holds, for the slot it gets: rows, items, steps or points; one else. */
export function linesOf(value: BlockValue | undefined): number {
  if (!value) return 0;
  return value.table?.rows.length ?? value.checklist?.items.length ?? value.timeline?.steps.length ?? value.items?.length ?? value.rows?.length ?? value.series?.length ?? 1;
}

/** Each shown part's place on the page, in their order: an overview first, across the page, two rows
 *  (the whole grid when it stands alone); the others side by side in the rows left, a part that shows one
 *  figure the narrower beside one with rows. */
export function pageSizes(kinds: readonly string[]): { span: number; rows: number }[] {
  const top = kinds[0] === OVERVIEW ? 1 : 0;
  const rest = kinds.slice(top);
  const rows = top ? 1 : 3;
  const figure = rest.length === 2 ? rest.findIndex((k) => ONE_FIGURE.has(k)) : -1;
  const spans = rest.length === 2 && figure >= 0 ? rest.map((_, n) => (n === figure ? 4 : 8)) : rest.map(() => 12 / Math.max(1, Math.min(rest.length, 3)));
  return [...(top ? [{ span: 12, rows: rest.length ? 2 : 3 }] : []), ...spans.map((span) => ({ span, rows }))];
}

/** A report's parts as the page a project was kept with draws them: its overview apart, and when there is
 *  one, the checklists right after it (played: the wedding's checklist came third and stood under "more"
 *  at 1366 × 768), the others in their order. */
export function keptParts<B extends { kind: string }>(blocks: readonly B[]): { overview: B | undefined; parts: B[] } {
  const overview = blocks.find((b) => b.kind === OVERVIEW);
  const rest = blocks.filter((b) => b !== overview);
  const parts = overview ? [...rest.filter((b) => b.kind === "checklist"), ...rest.filter((b) => b.kind !== "checklist")] : rest;
  return { overview, parts };
}

/** On the page a project was kept with, its parts in their order: its overview first (COMPOSITION.md 5:
 *  with the checklist, the overview the person comes back to), across the page, two rows when the stage
 *  holds three or more and one else; then its parts, and the answer it was kept with after them. With no
 *  overview, the answer first, as before. */
export function keptOrder<T extends { id: string; span?: number; rows?: number }>(overview: T | undefined, parts: readonly T[], answer: readonly T[], maxRows: number): T[] {
  if (!overview) return [...answer, ...parts];
  return [{ ...overview, span: 12, rows: maxRows >= 3 ? 2 : 1 }, ...parts, ...answer];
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
