// How the workspace stands on the stage (FRAMEWORK §6, DESIGN.md "2 Use"): a project built up from one
// sentence keeps its blueprint's archetype, so its panels stand as the plan was drawn. A flow leads with
// its figure and reads on beside it; a matrix and a canvas give their grid or their candidates the
// stage's width; a map stands tall beside what it places; a ledger and a timeline run as a band across
// the top over what they hold; a pipeline's stages stand side by side. Every arrangement fills twelve
// columns and the rows the stage's height holds, with no hole, so nothing scrolls: whole panels only, and
// what does not fit is counted in one last panel ("3 more") that opens each of them (fit.tsx's rule).

import type { Archetype, PartGlyph } from "../../lib/contract";

/** The least height of an L0 panel that keeps its graphic and its line (px). */
export const ROW_MIN = 140;
export const COLUMNS = 12;
/** The most panels side by side in a full row, so none drops under a readable width at 1280 px. */
const PER_ROW = 4;

/** How many rows of at least ROW_MIN the stage's height holds, between 1 and 4. */
export function rowsFor(height: number, gap: number): number {
  if (!(height > 0)) return 3;
  return Math.max(1, Math.min(4, Math.floor((height + gap) / (ROW_MIN + gap))));
}

export interface Tile {
  id: string;
  glyph?: PartGlyph;
}

export interface Slot {
  id: string;
  span: number;
  rows: number;
}

export interface Arrangement {
  /** The grid's rows, each a share of the stage's height. */
  rows: number;
  /** In placement order: each slot fills the next free cells, row by row. */
  slots: Slot[];
  /** Panels that do not fit, in order; the last slot is then `MORE`. */
  spare: string[];
}

/** The id of the slot that counts the spare panels. */
export const MORE = "lm-more";

interface Lead {
  glyphs: PartGlyph[];
  cols: number;
  /** Rows it spans; "all" stands the height of the stage. */
  rows: number | "all";
}

/** The panel each archetype leads with, and the room it takes. A pipeline has none: its stages are equal. */
const LEADS: Record<Archetype, Lead | null> = {
  flow: { glyphs: ["dist", "range", "graph", "curve", "gauge", "spark", "flow"], cols: 6, rows: 2 },
  pipeline: null,
  matrix: { glyphs: ["matrix", "people"], cols: 8, rows: 2 },
  canvas: { glyphs: ["triptych", "gallery", "image"], cols: 8, rows: 2 },
  map: { glyphs: ["map"], cols: 6, rows: "all" },
  ledger: { glyphs: ["lanes", "dist", "curve", "gauge", "spark"], cols: COLUMNS, rows: 1 },
  timeline: { glyphs: ["timeline", "steps"], cols: COLUMNS, rows: 1 },
};

/** n items into k rows, as even as can be, the fuller rows first. */
function spread(n: number, k: number): number[] {
  const base = Math.floor(n / k);
  const extra = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
}

/** n items into `height` rows of `width` columns, at most `per` a row; a lone item in a tall region
 *  stands taller. Answers each item's span and rows, in placement order. */
function region(n: number, height: number, width: number, per: number): { span: number; rows: number }[] {
  if (n <= 0 || height <= 0) return [];
  if (n <= height) {
    // one a row: the height shared out, the first ones taller
    return spread(height, n).map((rows) => ({ span: width, rows }));
  }
  const counts = spread(n, height);
  const out: { span: number; rows: number }[] = [];
  for (const c of counts) {
    const k = Math.max(1, Math.min(per, c));
    for (let i = 0; i < k; i++) out.push({ span: width / k, rows: 1 });
  }
  return out;
}

/** The most panels a region holds. */
const holds = (height: number, width: number, per: number) => (width > 0 ? height * per : 0);

/** Items a row of `width` columns can hold side by side, each at least three columns. */
const perRow = (width: number) => (width >= COLUMNS ? PER_ROW : width >= 6 ? 2 : width > 0 ? 1 : 0);

/**
 * The archetype's arrangement of a built-up project's panels in `maxRows` rows of twelve columns.
 * The panels keep the blueprint's order; the lead moves first.
 */
export function arrange(archetype: Archetype, tiles: readonly Tile[], maxRows: number): Arrangement {
  const R = Math.max(1, maxRows);
  if (!tiles.length) return { rows: 1, slots: [], spare: [] };
  const spec = LEADS[archetype];
  // the lead is the archetype's most telling drawing the blueprint has, in the archetype's order
  const byGlyph = spec ? spec.glyphs.map((g) => tiles.find((x) => x.glyph === g)).find((x) => !!x) : undefined;
  const lead = spec ? (byGlyph ?? tiles[0]!) : null;
  if (!spec || !lead || tiles.length === 1) return band(tiles.map((x) => x.id), R);
  const rest = tiles.filter((x) => x !== lead).map((x) => x.id);
  const leadRows = spec.rows === "all" ? R : Math.min(spec.rows, R);
  const sideW = COLUMNS - spec.cols;
  const sidePer = perRow(sideW);
  const belowH = R - leadRows;
  const cap = holds(leadRows, sideW, sidePer) + holds(belowH, COLUMNS, PER_ROW);
  // a band lead on a stage of one row leaves no room beside or below it: the panels stand side by side
  if (cap === 0) return band(tiles.map((x) => x.id), R);
  const { shown, spare } = cut(rest, cap);
  // the side fills first, then the rows below as few as hold the rest
  const side = Math.min(shown.length, holds(leadRows, sideW, sidePer));
  const below = shown.length - side;
  const belowRows = below ? Math.min(belowH, Math.ceil(below / PER_ROW)) : 0;
  // with nothing beside a lead that is not a band, it takes the whole width
  const leadCols = side ? spec.cols : COLUMNS;
  const sizes = [...region(side, leadRows, sideW, sidePer), ...region(below, belowRows, COLUMNS, PER_ROW)];
  const slots: Slot[] = [{ id: lead.id, span: leadCols, rows: leadRows }, ...shown.map((id, i) => ({ id, ...sizes[i]! }))];
  return { rows: leadRows + belowRows, slots, spare };
}

/** Equal panels side by side, as few rows as hold them (a pipeline's stages, or one panel alone). */
function band(ids: string[], R: number): Arrangement {
  const { shown, spare } = cut(ids, R * PER_ROW);
  const rows = Math.min(R, Math.ceil(shown.length / PER_ROW));
  const sizes = region(shown.length, rows, COLUMNS, PER_ROW);
  // a band of fewer panels than rows stands one row tall each, side by side
  const flat = shown.length <= PER_ROW;
  return {
    rows: flat ? 1 : rows,
    slots: shown.map((id, i) => (flat ? { id, span: COLUMNS / shown.length, rows: 1 } : { id, ...sizes[i]! })),
    spare,
  };
}

/** The first `cap` ids shown; past it, one place goes to the count of the rest. */
function cut(ids: string[], cap: number): { shown: string[]; spare: string[] } {
  if (ids.length <= cap) return { shown: ids, spare: [] };
  const keep = Math.max(0, cap - 1);
  return { shown: [...ids.slice(0, keep), MORE], spare: ids.slice(keep) };
}

/**
 * Parts with their own spans (a composed report) in `maxRows` rows: placed as the grid places them, row
 * by row; the first that would not fit and every one after it are spare, and the last place shown counts
 * them. The parts keep their spans; a hole a span leaves stays a hole.
 */
export function fitParts(parts: readonly { id: string; span: number; rows?: number }[], maxRows: number): Arrangement {
  const R = Math.max(1, maxRows);
  const placed = place(parts, R);
  if (placed.length === parts.length) return { rows: R, slots: parts.map((p) => ({ id: p.id, span: p.span, rows: p.rows ?? 1 })), spare: [] };
  // room for the count: take back parts until a small slot for it fits
  for (let keep = placed.length; keep >= 0; keep--) {
    const shown = [...parts.slice(0, keep).map((p) => ({ id: p.id, span: p.span, rows: p.rows ?? 1 })), { id: MORE, span: 3, rows: 1 }];
    if (place(shown, R).length === shown.length) return { rows: R, slots: shown, spare: parts.slice(keep).map((p) => p.id) };
  }
  return { rows: R, slots: [{ id: MORE, span: COLUMNS, rows: 1 }], spare: parts.map((p) => p.id) };
}

/** CSS grid's sparse auto-placement over `R` rows: the parts that fit, in order, until one does not. */
function place(parts: readonly { span: number; rows?: number }[], R: number): number[] {
  const used = Array.from({ length: R }, () => Array<boolean>(COLUMNS).fill(false));
  let r = 0;
  let c = 0;
  const fits: number[] = [];
  for (const [i, p] of parts.entries()) {
    const span = Math.max(1, Math.min(COLUMNS, p.span));
    const rows = Math.max(1, p.rows ?? 1);
    let found = false;
    while (r < R) {
      if (c + span > COLUMNS) {
        r++;
        c = 0;
        continue;
      }
      const free = r + rows <= R && used.slice(r, r + rows).every((row) => row.slice(c, c + span).every((x) => !x));
      if (free) {
        for (let y = r; y < r + rows; y++) for (let x = c; x < c + span; x++) used[y]![x] = true;
        c += span;
        found = true;
        break;
      }
      c++;
    }
    if (!found) break;
    fits.push(i);
  }
  return fits;
}
