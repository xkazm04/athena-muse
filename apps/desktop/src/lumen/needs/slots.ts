// The places a need's page gives its parts, of the grid's three rows and twelve columns. The page only
// informs (COMPOSITION.md 3): her words and her questions are on the decision panel beside it, so the parts
// take the grid. The model says which parts the page holds and how much each matters (an outline slot's
// `weight`); the place each takes is decided here, from a short list of spans (12, 8, 6, 4) and rows, by
// what the part holds (model-composed-workspace, composition-region): an overview that draws a strip is one
// row across, one that draws many tiles takes two; a long list stands as a column the page's height; a
// table of three columns or more takes the wider place; what is left of the page is shared by the rest.

import type { BlockValue, OverviewSpec, SlotWeight } from "../../lib/contract";
import { fitParts } from "../use/arrange";

/** Parts that show one figure: beside a part with rows they take the narrower place. */
const ONE_FIGURE: ReadonlySet<string> = new Set(["stat", "gauge"]);
/** The kind of the part that opens the page with the whole of it (the overview package's). */
export const OVERVIEW = "overview";
/** The grid a need's page stands on. */
export const PAGE_ROWS = 3;
/** Lines from which a list earns the page's height as a column beside a two-row overview. */
const COLUMN_LINES = 6;
/** Tiles from which an overview's graphic earns two rows; under it, one row across says it whole. */
const TILES_TALL = 7;
/** Columns from which a table needs the wider place to keep its heads whole. */
const WIDE_COLUMNS = 3;

/** What the page's layout reads of one part: its kind, how many lines it holds, its table's columns, how
 *  much it matters, and an overview's drawing. */
export interface PagePart {
  kind: string;
  lines: number;
  columns?: number;
  weight?: SlotWeight;
  overview?: OverviewSpec;
}

export interface Place {
  span: number;
  rows: number;
}

/** How many lines a part's value holds, for the slot it gets: rows, items, steps or points; one else. */
export function linesOf(value: BlockValue | undefined): number {
  if (!value) return 0;
  return value.table?.rows.length ?? value.checklist?.items.length ?? value.timeline?.steps.length ?? value.items?.length ?? value.rows?.length ?? value.series?.length ?? 1;
}

/** The rows an overview's drawing needs, across the page: a dashboard's strip and a route without bookings
 *  hung on it say themselves in one; a collage or a board of many tiles takes two. */
export function overviewRows(spec: OverviewSpec | undefined): number {
  if (!spec) return 2;
  const lines = spec.tiles.filter((x) => !!x.item);
  if (spec.kind === "dashboard") return 1;
  if (spec.kind === "map") return lines.some((x) => x.group?.startsWith("stop:")) ? 2 : 1;
  const shown = spec.kind === "collage" ? lines.filter((x) => x.price !== undefined).length || lines.length : lines.length;
  return shown >= TILES_TALL ? 2 : 1;
}

const RANK: Record<SlotWeight, number> = { primary: 0, supporting: 1, aside: 2 };
const wide = (p: PagePart) => p.kind === "table" && (p.columns ?? 0) >= WIDE_COLUMNS;
/** A part that reads well as a narrow column the page's height: a list of things, not a wide table. */
const listKind = (p: PagePart) => p.kind === "checklist" || p.kind === "timeline" || (p.kind === "table" && !wide(p));
const columnar = (p: PagePart) => (p.kind === "checklist" || p.kind === "timeline" || (p.kind === "table" && !wide(p))) && p.lines >= COLUMN_LINES;

/** The parts beside an overview in the order they take their places: the more they matter, the sooner;
 *  her order among equals. Answers their indexes. */
export function pageOrder(parts: readonly PagePart[]): number[] {
  return parts.map((_, n) => n).sort((a, b) => RANK[parts[a]!.weight ?? "supporting"] - RANK[parts[b]!.weight ?? "supporting"] || a - b);
}

/** One band of the page: `n` parts side by side in `rows` rows, a wide table or the one that matters most
 *  the wider place when there are two, a part that shows one figure the narrower. */
function band(parts: readonly PagePart[], rows: number, width = 12): Place[] {
  if (!parts.length) return [];
  if (parts.length === 1) return [{ span: width, rows }];
  if (parts.length === 2) {
    const [a, b] = parts as [PagePart, PagePart];
    const narrow = width === 12 ? 4 : width / 2;
    const broad = width - narrow;
    const figure = parts.findIndex((p) => ONE_FIGURE.has(p.kind));
    // a wide table leads unless the list beside it has more lines to show: then they share halves
    const roomier = wide(a) !== wide(b) && (wide(a) ? b : a).lines > (wide(a) ? a : b).lines;
    if (figure < 0 && roomier) return [{ span: width / 2, rows }, { span: width / 2, rows }];
    const lead = figure >= 0 ? 1 - figure : wide(a) !== wide(b) ? (wide(a) ? 0 : 1) : RANK[a.weight ?? "supporting"] !== RANK[b.weight ?? "supporting"] ? (RANK[a.weight ?? "supporting"] < RANK[b.weight ?? "supporting"] ? 0 : 1) : -1;
    if (lead < 0) return [{ span: width / 2, rows }, { span: width / 2, rows }];
    return parts.map((_, n) => ({ span: n === lead ? broad : narrow, rows }));
  }
  const each = Math.max(4, Math.floor(width / parts.length));
  return parts.map(() => ({ span: each, rows }));
}

export interface Placed extends Place {
  /** The part's index in what was given. */
  at: number;
}

/**
 * Where each part stands on the page, in the order the grid places them (`at` is its index in `parts`).
 * An overview, given first, stands across the page in the rows its drawing needs (`overviewRows`) and the
 * parts share the rows it leaves, the more they matter the sooner (`pageOrder`); when it takes two and a
 * list beside it is long, the overview takes eight columns and the list a column the page's height, the
 * rest under the overview. With no overview, the part that matters most and a long list share the page so.
 * `roomy`: the page measured the column hiding lines while the side beside it ends early; with one part
 * or none under the lead, the column takes half the page (NeedStage's useRoomy).
 */
export function pagePlan(parts: readonly PagePart[], roomy = false): Placed[] {
  if (!parts.length) return [];
  const top = parts[0]!.kind === OVERVIEW ? 0 : -1;
  const ranked = pageOrder(parts.slice(top + 1)).map((n) => n + top + 1);
  if (top === 0 && !ranked.length) return [{ at: 0, span: 12, rows: PAGE_ROWS }];
  // the column: of the lists that read as one, the one that matters most, the longest among equals
  const lists = ranked.filter((n) => columnar(parts[n]!)).sort((a, b) => RANK[parts[a]!.weight ?? "supporting"] - RANK[parts[b]!.weight ?? "supporting"] || parts[b]!.lines - parts[a]!.lines);
  // a single list beside an overview is its column however short: under a tall graphic its one row held
  // no line at all (UI night: the mortgage's five milestones, "5 more" alone)
  const only = top === 0 && ranked.length === 1 && listKind(parts[ranked[0]!]!) ? ranked[0] : undefined;
  const column = lists[0] ?? only;
  // The overview is drawn from the parts, so the parts' lines come first: with three parts, or a second
  // long list beside the column, each needs two rows to show its lines (played: the wedding's and the
  // trip's lists stood one row tall showing only "11 more"), and the overview takes one row across.
  const tall = top === 0 ? (ranked.length >= 3 || lists.length >= 2 ? 1 : overviewRows(parts[0]!.overview)) : PAGE_ROWS;
  const of = (list: number[]) => list.map((n) => parts[n]!);
  if (column !== undefined && (top === 0 ? tall >= 2 : ranked.length >= 2)) {
    const others = ranked.filter((n) => n !== column);
    // the lead (the overview, or the part that matters most), the column beside it, the rest under the lead
    const lead = top === 0 ? 0 : others.shift()!;
    // two parts alone, the list with more lines than the lead: they share halves (UI night, critic: a
    // three-row table took two thirds of the page while the checklist beside it hid three of seven)
    if (top < 0 && !others.length && parts[lead]!.lines < parts[column]!.lines)
      return [
        { at: lead, span: 6, rows: PAGE_ROWS },
        { at: column, span: 6, rows: PAGE_ROWS },
      ];
    // `roomy`, the page measured the column hiding lines beside a side that ends early: they share halves
    const half = roomy && others.length <= 1;
    const under = band(of(others), 1, half ? 6 : 8);
    return [
      { at: lead, span: half ? 6 : 8, rows: others.length ? 2 : PAGE_ROWS },
      { at: column, span: half ? 6 : 4, rows: PAGE_ROWS },
      ...others.map((n, i) => ({ at: n, ...under[i]! })),
    ];
  }
  const shared = band(of(ranked), PAGE_ROWS - (top === 0 ? tall : 0));
  return [...(top === 0 ? [{ at: 0, span: 12, rows: tall }] : []), ...ranked.map((n, i) => ({ at: n, ...shared[i]! }))];
}

/** The page beside the docked panel: two columns at most (UI night, critic: three columns of about 460
 *  px beside it, a checklist wrapping every step to four lines in 303 px). As `pagePlan` while it draws
 *  two columns, a column and its lead sharing halves (a third of what the panel leaves is too narrow to
 *  read a step in); three parts or more: the overview a row across, the column (the list that reads as
 *  one, else the part that matters most) one side, the others a row each beside it, the last taking what
 *  is left. */
export function dockPlan(parts: readonly PagePart[]): Placed[] {
  const top = parts[0]?.kind === OVERVIEW ? 0 : -1;
  const ranked = pageOrder(parts.slice(top + 1)).map((n) => n + top + 1);
  if (ranked.length < 3) return pagePlan(parts, true);
  const rows = PAGE_ROWS - (top === 0 ? 1 : 0);
  const column = ranked.filter((n) => columnar(parts[n]!)).sort((a, b) => parts[b]!.lines - parts[a]!.lines)[0] ?? ranked[0]!;
  const others = ranked.filter((n) => n !== column);
  const side = others.map((at, n) => ({ at, span: 6, rows: n === others.length - 1 ? Math.max(1, rows - n) : 1 }));
  // in the grid's order: the first of the others, the column beside it, the rest under the first
  return [...(top === 0 ? [{ at: 0, span: 12, rows: 1 }] : []), side[0]!, { at: column, span: 6, rows }, ...side.slice(1)];
}

/** A plan's parts in one column, in its order: each takes a row, as tall as what it holds up to a third,
 *  and the last takes what is left. For her answer standing over a lone part (UI night, critic: the café's
 *  rule, then its table). */
export function stackPlan(plan: readonly Placed[]): Placed[] {
  return plan.map((x, n) => ({ at: x.at, span: 12, rows: n === plan.length - 1 ? Math.max(1, PAGE_ROWS - n) : 1 }));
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
