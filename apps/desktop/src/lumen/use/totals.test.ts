// An overview's money (use/totals.ts): a line that is its lines' own total is not counted, and a cap she
// set is read from her words. Fixtures invented.
import { describe, expect, it } from "vitest";
import type { OverviewSpec, OverviewTile } from "../../lib/contract";
import { capIn, withoutTotals } from "./totals";

const line = (id: string, label: string, price: number, currency = "EUR"): OverviewTile => ({ id, label, item: id, weight: 1, price, currency });

describe("an overview's total", () => {
  it("leaves out a line labelled as the total, and sums the rest (UI night, z- pass: the wedding's €36,000 for €18,000)", () => {
    const spec: OverviewSpec = {
      kind: "collage",
      title: "The wedding",
      assumed: false,
      tiles: [line("venue", "Venue", 6000), line("food", "Food and drink", 9000), line("music", "Band", 3000), line("total", "Total", 18000)],
      total: 36000,
      currency: "EUR",
    };
    const { spec: out, left } = withoutTotals(spec);
    expect(left.map((x) => x.id)).toEqual(["total"]);
    expect(out.total).toBe(18000);
    expect(out.tiles.map((x) => x.id)).toEqual(["venue", "food", "music"]);
  });

  it("leaves out a line equal to the sum of all the others, whatever its label", () => {
    const spec: OverviewSpec = { kind: "board", title: "", assumed: false, tiles: [line("a", "Flights", 900), line("b", "Hotels", 1100), line("c", "Budget for the trip", 2000)], total: 4000, currency: "EUR" };
    const { spec: out, left } = withoutTotals(spec);
    expect(left.map((x) => x.id)).toEqual(["c"]);
    expect(out.total).toBe(2000);
  });

  it("keeps every line when none is a total, and a dashboard as it is", () => {
    const spec: OverviewSpec = { kind: "collage", title: "", assumed: false, tiles: [line("a", "Cake", 300), line("b", "Flowers", 200), line("c", "Venue", 900)], total: 1400, currency: "EUR" };
    expect(withoutTotals(spec)).toEqual({ spec, left: [] });
    // two lines: one equal to the other is no sum of others
    const two: OverviewSpec = { ...spec, tiles: [line("a", "Cake", 300), line("b", "Cake again", 300)], total: 600 };
    expect(withoutTotals(two).left).toEqual([]);
    const dash: OverviewSpec = { kind: "dashboard", title: "", assumed: false, tiles: [line("a", "Total", 5)] };
    expect(withoutTotals(dash).left).toEqual([]);
  });

  it("reads the cap she set, in the overview's currency", () => {
    expect(capIn("Plan a week of dinners for the four of us, under €90 and no fish.", "EUR")).toBe(90);
    expect(capIn("A wedding in September with a budget of 18 000 EUR", "EUR")).toBe(18000);
    expect(capIn("no more than $1,250.50 on the trip", "USD")).toBe(1250.5);
    expect(capIn("under 10 000 Kč", "CZK")).toBe(10000);
    expect(capIn("under €90", "USD")).toBeNull(); // another currency: not this cap
    expect(capIn("dinners for four, about €90 a week", "EUR")).toBeNull(); // a figure, not a cap
    expect(capIn("under €90", undefined)).toBeNull();
  });
  it("sums the total from the lines it keeps, and says the total as written when it differed (UI night, the last critic: €66.70 over lines of €63.70)", () => {
    const spec: OverviewSpec = { kind: "board", title: "Dinners", assumed: false, currency: "EUR", total: 66.7, tiles: [line("a", "Chicken", 40), line("b", "Rice", 23.7)] };
    const out = withoutTotals(spec);
    expect(out.spec.total).toBe(63.7);
    expect(out.said).toBe(66.7);
    expect(withoutTotals({ ...spec, total: 63.7 }).said).toBeUndefined();
  });
});
