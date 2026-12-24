// What the page's words and parts say agrees with its data (needs/agree.ts). Fixtures invented, after the
// café's and the flat's pages of UI night.
import { beforeEach, describe, expect, it } from "vitest";
import type { TableValue } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { agreeing, withoutEstimate } from "./agree";

const table = (heads: string[], rows: (string | number | null)[][]): TableValue => ({
  columns: heads,
  heads,
  rows: rows.map((cells, n) => ({ record_id: `r${n}`, cells })),
  more: 0,
});

const REORDER = table(
  ["Item", "Reorder when stock falls to", "Use per day", "Delivery (days)"],
  [
    ["Coffee (kg)", 1.5, 0.18, 5],
    ["Milk (litres)", 16, 2, 5],
    ["Cups (pieces)", 160, 20, 5],
  ],
);

beforeEach(() => setLocale("en"));

describe("her words against the page's tables", () => {
  it("drops a sentence that gives a table's row a figure the table does not hold, and says the figures are the table's (UI night, the last critic: the café's 2 kg, 200 cups and 15 L against 1.5, 160 and 16)", () => {
    const words = "Reorder coffee at about 2 kg left and cups at about 200. For long-life milk, reorder at about 15 litres. Fresh milk is bought every few days.\n\nCheck the shelves today.";
    const { text, dropped } = agreeing(words, [REORDER]);
    expect(dropped).toBe(2);
    expect(text).toBe("For coffee, cups, and milk, the figures are the table's. Fresh milk is bought every few days.\n\nCheck the shelves today.");
  });

  it("keeps a sentence whose figures the table holds, one that names no row, and one with no figure", () => {
    const words = "Reorder milk at 16 litres. Order 3 boxes of sugar. Coffee runs out first.";
    expect(agreeing(words, [REORDER])).toEqual({ text: words, dropped: 0 });
    // a digit inside a word ("A1") is no figure, and "18,000" is one figure
    expect(agreeing("From A1 the milk lasts.", [REORDER]).dropped).toBe(0);
    expect(agreeing("The milk costs 18,000.", [table(["Item", "Cost"], [["Milk", 18000]])]).dropped).toBe(0);
    expect(agreeing(words, []).text).toBe(words);
  });
});

describe("a table beside a page with no estimate", () => {
  it("loses the columns that name the estimate (UI night, the last critic: CZK 8,900,000 'in the estimate' beside 'too few listings to estimate')", () => {
    const value = { table: table(["Factor", "In the estimate (CZK)", "Typical effect (%)"], [["Renovated 2019", 400000, 5]]) };
    const out = withoutEstimate(value)!.table!;
    expect(out.heads).toEqual(["Factor", "Typical effect (%)"]);
    expect(out.rows[0]!.cells).toEqual(["Renovated 2019", 5]);
    // a table that names no estimate, or nothing but, is left as it is
    const plain = { table: table(["Item", "Cost"], [["Venue", 1]]) };
    expect(withoutEstimate(plain)).toBe(plain);
  });
});
