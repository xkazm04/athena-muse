// What an overview's money counts (UI night, the director on the z- pass): a line that is the lines' own
// total is not one of them, and a cap she set is said beside the total. Pure: the overview renderer
// (overview.tsx) draws what these answer. The daemon drops such a line too (needs/overview.py `_lines`),
// so a page drawn before it stays right.

import type { OverviewSpec, OverviewTile } from "../../lib/contract";

/** A line labelled as a total: "Total", "Grand total", "Sum", "Celkem", "المجموع", "الإجمالي". */
const TOTAL = /^\s*(?:grand\s+|sub)?(?:total|sum|celkem|celkov[áéý]|součet|المجموع|الإجمالي|إجمالي)(?![\p{L}])/iu;

/** Within a cent, or half a percent of the figure: a total written by hand is rounded. */
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 0.005);

/** The spec without the lines that are its own total (labelled so, or the sum of all the others in their
 *  currency), its total always summed from the lines it keeps, never taken as written; the lines left
 *  out, and the total as written when it differed (`said`), to say so. Figures come from the data: the
 *  dinners' board said €66.70 over lines adding up to €63.70 (UI night, the last critic). A dashboard's
 *  figures are listings, not lines: it is left as it is. */
export function withoutTotals(spec: OverviewSpec): { spec: OverviewSpec; left: OverviewTile[]; said?: number } {
  if (spec.kind === "dashboard") return { spec, left: [] };
  const summed = (out: OverviewSpec, left: OverviewTile[]) => {
    if (spec.total === undefined) return { spec: out, left };
    const kept = out.tiles.filter((x) => !!x.item && x.price !== undefined && x.currency === spec.currency);
    if (!kept.length) return { spec: out, left };
    const total = Math.round(kept.reduce((s, x) => s + x.price!, 0) * 100) / 100;
    // a total dropped with its line is no total written wrong; a total that only differs is said
    const said = !left.length && Math.abs(total - spec.total) > 0.005 ? spec.total : undefined;
    return { spec: { ...out, total }, left, ...(said === undefined ? {} : { said }) };
  };
  const priced = spec.tiles.filter((x) => !!x.item && x.price !== undefined);
  const others = (tile: OverviewTile) => priced.filter((x) => x !== tile && x.currency === tile.currency);
  const left = priced.filter((tile) => {
    if (TOTAL.test(tile.label)) return true;
    const rest = others(tile);
    return rest.length >= 2 && near(tile.price!, rest.reduce((s, x) => s + x.price!, 0));
  });
  if (!left.length) return summed(spec, left);
  return summed({ ...spec, tiles: spec.tiles.filter((x) => !left.includes(x)) }, left);
}

/** Currency signs and words as she writes them, by their ISO 4217 code. */
const SIGNS: Record<string, string> = { "€": "EUR", $: "USD", "£": "GBP", "¥": "JPY", kč: "CZK", "د.إ": "AED" };

/** A cap on what she spends, in `currency`, as her words set it ("under €90", "a budget of 18 000 EUR",
 *  "no more than $500"); null when they set none in it. */
export function capIn(words: string, currency: string | undefined): number | null {
  if (!currency) return null;
  const unit = String.raw`(?:[€$£¥]|kč|د\.إ|[A-Z]{3})`;
  const amount = String.raw`(\d{1,3}(?:[ ,.\u00a0\u202f]\d{3})+|\d+)(?:[.,](\d{1,2}))?`;
  const cap = new RegExp(String.raw`(?:under|below|within|at most|no more than|up to|max(?:imum)?|budget(?: is| of)?|limit(?: of)?)\s*(?:(${unit})\s?${amount}|${amount}\s?(${unit}))`, "iu");
  const m = cap.exec(words);
  if (!m) return null;
  const sign = (m[1] ?? m[6] ?? "").toLowerCase();
  const code = SIGNS[sign] ?? sign.toUpperCase();
  if (code !== currency.toUpperCase()) return null;
  const whole = (m[2] ?? m[4] ?? "").replace(/[ ,.\u00a0\u202f]/g, "");
  const cents = m[3] ?? m[5];
  const n = Number(whole) + (cents ? Number(cents) / 10 ** cents.length : 0);
  return Number.isFinite(n) && n > 0 ? n : null;
}
