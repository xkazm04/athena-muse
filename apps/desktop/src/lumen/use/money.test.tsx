// Money as a person reads it (a real walk: a wedding budget showed "€700.00 · EUR" beside "€1,200"): a whole
// amount has no decimals, an amount with cents keeps two, and a list row never says the currency again after
// a figure that already shows it.
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block, BlockValue, RecordItem, ReportView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { resetShell } from "../shell/state";
import * as api from "../../lib/api";
import type { PartScope } from "./context";
import { centsIn, figure, moneyInText, plainHead } from "./format";
import { RENDERERS } from "./parts";
import { Scoped } from "./panel";

vi.mock("../../lib/api");

const rec = (id: string, body: RecordItem["body"]): RecordItem => ({
  id,
  space_id: "spc_w",
  kind: "note",
  key: id,
  rev: 1,
  body,
  by: "athena",
  created: "2026-12-20T09:00:00Z",
});

const VIEW: ReportView = {
  spec: { v: 1, vocab: 1, title: "The wedding", blocks: [] },
  default: false,
  rendered_at: "2026-12-21T10:00:00Z",
  dropped: 0,
  reasons: [],
  values: {},
  pinned: [],
};

const scope: PartScope = { spaceId: "spc_w", on: "report", view: VIEW, panelId: "b-budget", reload: vi.fn() };

function listRows(fields: string[], items: RecordItem[]): string[] {
  const block: Block = { id: "b-budget", kind: "list", title: "Budget", span: 6, config: { fields } };
  const value: BlockValue = { items };
  const { container } = render(<Scoped scope={scope}>{RENDERERS.list.body(block, value)}</Scoped>);
  return [...container.querySelectorAll(".lm-u-item small")].map((s) => s.textContent ?? "");
}

beforeEach(() => {
  setLocale("en");
  resetShell();
});

afterEach(() => {
  cleanup();
  setLocale("en");
});

describe("money", () => {
  it("shows a whole amount without decimals and an amount with cents with two, under a thousand and over", () => {
    expect(figure(700, "EUR")).toBe("€700");
    expect(figure(12.5, "EUR")).toBe("€12.50");
    expect(figure(0.3, "USD")).toBe("$0.30");
    expect(figure(1200, "EUR")).toBe("€1,200");
    // a sum read back with a float's dust is still whole
    expect(figure(0.1 + 0.2 + 699.7, "EUR")).toBe("€700");
  });

  it("never says the currency again after a figure already shown in it, and keeps any other unit", () => {
    expect(listRows(["title", "value", "unit"], [rec("r1", { title: "Flowers", value: 700, unit: "EUR" }), rec("r2", { title: "Cake", value: 212.5, unit: "EUR" })])).toEqual([
      "€700",
      "€212.50",
    ]);
    // a unit that is not money is said as it was
    expect(listRows(["title", "value", "unit"], [rec("r3", { title: "Hall", value: 120, unit: "seats" })])).toEqual(["120 seats · seats"]);
    // with no figure beside it, the currency is the only place it is said: it stays
    expect(listRows(["title", "unit"], [rec("r4", { title: "Band", value: 900, unit: "EUR" })])).toEqual(["EUR"]);
  });

  // played (UI night, critic): the dinners' board set "€4" beside "€7.50", and the flat's table
  // "54 m² × 170,000 CZK" beside "CZK 9,200,000": one part writes its money in one style
  it("writes a part's amounts with cents when one of them has cents, and none when none has", () => {
    expect(centsIn([4, 7.5, undefined, null])).toBe(true);
    expect(centsIn([450, 1200, undefined])).toBe(false);
    expect(centsIn([1200.5, 700])).toBe(false); // a thousand and over is whole whatever its dust
    expect(figure(4, "EUR", undefined, true)).toBe("€4.00");
    expect(figure(7.5, "EUR", undefined, true)).toBe("€7.50");
    expect(figure(1200, "EUR", undefined, true)).toBe("€1,200.00");
    expect(figure(450, "EUR", undefined, false)).toBe("€450");
    expect(figure(4, "EUR")).toBe("€4");
  });

  it("writes an amount in words the way the page writes money, its currency before it", () => {
    // Intl keeps a code and its amount together with a no-break space
    expect(moneyInText("54 m² × 170,000 CZK")).toBe("54 m² × CZK\u00a0170,000");
    // a price per m² in one style with the dashboard's (the flat's table beside "CZK 205,767/m²")
    expect(moneyInText("Asking about CZK 165,000 per m²")).toBe("Asking about CZK 165,000/m²");
    expect(moneyInText("Base: 9200000 CZK, about 450 EUR a month")).toBe("Base: CZK\u00a09,200,000, about €450 a month");
    expect(moneyInText("CZK 9,200,000 as listed")).toBe("CZK 9,200,000 as listed");
    expect(moneyInText("€7.50 a kilo")).toBe("€7.50 a kilo");
    expect(moneyInText("12.5 EUR")).toBe("€12.50");
    expect(moneyInText("Room 101, 3 nights")).toBe("Room 101, 3 nights");
    expect(moneyInText("ABC 12 is not money")).toBe("ABC 12 is not money");
  });

  it("writes a money column's nil as a dash and leaves an amount not known empty, never CZK 0 for either", () => {
    // played (UI night, critic): the flat's effects assumed none and the ones not known both read "CZK 0"
    const block: Block = { id: "b-price", kind: "table", title: "What sets its price", span: 6, config: {} };
    const rows = [
      { record_id: "r1", cells: ["Base", 8900000, "54 m²"] },
      { record_id: "r2", cells: ["Building", 0, "Brick (assumed)"] },
      { record_id: "r3", cells: ["Street", null, "Not known yet"] },
    ];
    const value: BlockValue = { table: { columns: ["what", "effect", "flat"], heads: ["What", "Effect on price (CZK)", "Your flat"], rows, more: 0 } };
    const { container } = render(<Scoped scope={scope}>{RENDERERS.table.body(block, value)}</Scoped>);
    const effect = [...container.querySelectorAll("tbody tr")].map((r) => r.querySelectorAll("td")[1]!.textContent);
    expect(effect).toEqual(["CZK\u00a08,900,000", "–", ""]);
    // a column that is not money keeps an empty cell empty
    expect(container.querySelectorAll("tbody tr")[2]!.querySelectorAll("td")[2]!.textContent).toBe("Not known yet");
  });

  it("writes a year, an id or a code as it is, never grouped and never summed (UI night, z- pass: the sources' \"2,019\")", () => {
    const block: Block = { id: "b-src", kind: "table", title: "Sources to cite", span: 6, config: {}, variant: "ledger" };
    const rows = [
      { record_id: "r1", cells: ["Qian et al.", 2019, 1200] },
      { record_id: "r2", cells: ["EU Decision", 2024, 30] },
    ];
    const value: BlockValue = { table: { columns: ["what", "year", "n"], heads: ["Source", "Year", "Sample size"], rows, more: 0 } };
    const { container } = render(<Scoped scope={scope}>{RENDERERS.table.body(block, value)}</Scoped>);
    const years = [...container.querySelectorAll("tbody tr")].map((r) => r.querySelectorAll("td")[1]!.textContent);
    expect(years).toEqual(["2019", "2024"]);
    // its foot sums the sample sizes, never the years
    const foot = [...container.querySelectorAll("tfoot td")].map((d) => d.textContent);
    expect(foot[1]).toBe("");
    expect(foot[2]).toBe("1,230");
    expect(plainHead("Year")).toBe(true);
    expect(plainHead("ID")).toBe(true);
    expect(plainHead("Yearly cost (EUR)")).toBe(false);
  });

  it("sets a checklist's costs in one style, the sum with them", () => {
    vi.mocked(api.spaceRecords).mockResolvedValue([]);
    const block: Block = { id: "b-shop", kind: "checklist", title: "Shopping", span: 6, config: {} };
    const items = [
      { record_id: "r1", key: "L/1", text: "Eggs", done: false, cost: 4, currency: "EUR" },
      { record_id: "r2", key: "L/2", text: "Ham", done: false, cost: 7.5, currency: "EUR" },
    ];
    const value: BlockValue = { checklist: { items, done: 0, total: 2, more: 0, cost_total: 11.5, cost_currency: "EUR" } };
    const { container } = render(<Scoped scope={scope}>{RENDERERS.checklist.body(block, value)}</Scoped>);
    expect([...container.querySelectorAll(".lm-l-cost")].map((c) => c.textContent)).toEqual(["€4.00", "€7.50", "€11.50"]); // the sum among them
  });
});
