// Money as a person reads it (a real walk: a wedding budget showed "€700.00 · EUR" beside "€1,200"): a whole
// amount has no decimals, an amount with cents keeps two, and a list row never says the currency again after
// a figure that already shows it.
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block, BlockValue, RecordItem, ReportView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { resetShell } from "../shell/state";
import type { PartScope } from "./context";
import { figure } from "./format";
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
});
