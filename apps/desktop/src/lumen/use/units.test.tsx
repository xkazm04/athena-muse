// Figures over two units (ADR NEXT-r): a panel shows both amounts, never converted, says what it did not
// add or draw, and is never "Nothing to count yet" while there is something.
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block, BlockKind, BlockValue, ReportView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { resetShell } from "../shell/state";
import type { PartScope } from "./context";
import { Scoped } from "./panel";
import { RENDERERS, stateOf } from "./parts";

vi.mock("../../lib/api");

const VIEW: ReportView = {
  spec: { v: 1, vocab: 1, title: "Costs", blocks: [] },
  default: false,
  rendered_at: "2027-01-10T10:00:00Z",
  dropped: 0,
  reasons: [],
  values: {},
  pinned: [],
};
const scope: PartScope = { spaceId: "spc_u", on: "report", view: VIEW, panelId: "b", reload: vi.fn() };
const block = (kind: BlockKind, config: Block["config"] = {}): Block => ({ id: "b", kind, title: "Cost", span: 6, config, binding: { kind: "stat", field: "value", agg: "sum" } });
const drawn = (node: React.ReactNode) => render(<Scoped scope={scope}>{node}</Scoped>).container.textContent ?? "";
const body = (b: Block, v: BlockValue) => drawn(RENDERERS[b.kind].body(b, v));
const more = (b: Block, v: BlockValue) => drawn(RENDERERS[b.kind].more!(b, v));

beforeEach(() => {
  setLocale("en");
  resetShell();
});
afterEach(() => {
  cleanup();
  setLocale("en");
});

describe("a sum over two currencies", () => {
  const value: BlockValue = { value: 700, unit: "EUR", apart: [{ value: 100, count: 1, unit: "USD" }], without: 2 };

  it("shows both amounts and how many had no figure", () => {
    for (const text of [body(block("stat"), value), more(block("stat"), value)]) {
      expect(text).toContain("€700");
      expect(text).toContain("$100");
      expect(text).toContain("2 records had no figure");
      expect(text).not.toContain("800");
    }
  });

  it("is not empty when its records have no figure", () => {
    expect(stateOf(block("stat"), { without: 3 }, undefined).state).toBe("ready");
    expect(body(block("stat"), { without: 3 })).toContain("3 records had no figure");
    expect(stateOf(block("stat"), {}, undefined).state).toBe("empty");
  });

  it("says it in Arabic too", () => {
    setLocale("ar");
    expect(body(block("stat"), value)).not.toContain("had no figure");
  });
});

describe("drawings say what they leave out", () => {
  const apart = [{ count: 2, unit: "USD" }];
  const cases: [BlockKind, BlockValue, Block["config"]][] = [
    ["trend", { series: [{ t: "2027-01-01T00:00:00Z", v: 5 }], unit: "EUR", apart }, {}],
    ["trend", { rows: [{ label: "Fees", series: [{ t: "2027-01-01T00:00:00Z", v: 5 }], unit: "EUR" }], apart }, { rows: [{ label: "Fees", binding: { kind: "stat" } }] }],
    ["range", { range: { low: 1, median: 2, high: 3, n: 3 }, unit: "EUR", apart }, {}],
    ["distribution", { bins: [{ low: 1, high: 3, count: 3 }], unit: "EUR", apart }, {}],
  ];
  it.each(cases)("%s", (kind, value, config) => {
    for (const text of [body(block(kind, config), value), more(block(kind, config), value)]) expect(text).toContain("2 readings in USD not drawn");
  });

  it("names readings with no unit", () => {
    expect(body(block("range"), { range: { low: 1, median: 2, high: 3, n: 3 }, unit: "EUR", apart: [{ count: 1 }] })).toContain("1 reading with no unit not drawn");
  });
});

describe("an error cost over two currencies", () => {
  const sides = [
    { label: "Late", count: 1, cost: 100, unit: "USD" },
    { label: "Early", count: 2, cost: 50, unit: "EUR" },
    { label: "Never", count: 3, cost: 20, unit: "EUR" },
  ];
  const value: BlockValue = { sides };

  it("shows both amounts and compares only one unit", () => {
    const text = body(block("error_cost"), value);
    expect(text).toContain("€70");
    expect(text).toContain("$100");
    expect(text).toContain("Most at stake: Early");
    expect(text).toContain("In USD, not compared");
    const { container } = render(<Scoped scope={scope}>{RENDERERS.error_cost.body(block("error_cost"), value)}</Scoped>);
    // each unit's bars are drawn on their own scale: the largest of each is full
    expect([...container.querySelectorAll<HTMLElement>(".lm-u-bars__bar i")].map((i) => i.style.inlineSize)).toEqual(["100%", "40%", "100%"]);
  });

  it("counts what a way holds in another unit", () => {
    const mixed: BlockValue = { sides: [{ label: "Late", count: 3, cost: 700, unit: "EUR" }], apart: [{ value: 100, count: 1, unit: "USD" }] };
    expect(body(block("error_cost"), mixed)).toContain("$100");
    expect(more(block("error_cost"), mixed)).toContain("Also $100, not added");
  });
});
