// The places a need's page gives its parts (needs/slots.ts): the model says what each part is and how much
// it matters; the page gives each its size and place by what it holds (COMPOSING.md).
import { describe, expect, it } from "vitest";
import { fitParts } from "../use/arrange";
import { dockPlan, keptOrder, keptParts, keptRows, OVERVIEW, overviewRows, pagePlan, stackPlan, type PagePart } from "./slots";

describe("the places of a need's page", () => {
  const part = (kind: string, lines = 4, more: Partial<PagePart> = {}): PagePart => ({ kind, lines, ...more });
  const overview = (kind: "collage" | "map" | "dashboard" | "board", tiles = 8): PagePart => ({
    kind: OVERVIEW,
    lines: 0,
    overview: { kind, title: "", assumed: false, tiles: Array.from({ length: tiles }, (_, n) => ({ id: `t${n}`, label: "", item: `i${n}` })) },
  });
  const sizes = (plan: ReturnType<typeof pagePlan>) => plan.map(({ at, span, rows }) => [at, span, rows]);

  it("gives the parts the whole grid, side by side, a figure the narrower beside a part with rows", () => {
    expect(sizes(pagePlan([part("table")]))).toEqual([[0, 12, 3]]);
    expect(sizes(pagePlan([part("table", 3), part("stat", 1)]))).toEqual([
      [0, 8, 3],
      [1, 4, 3],
    ]);
    expect(pagePlan([part("table", 3), part("checklist", 3), part("timeline", 3)]).map((p) => p.span)).toEqual([4, 4, 4]);
    expect(pagePlan([])).toEqual([]);
    // played (UI night, critic): a three-row table took two thirds of the page while the checklist beside
    // it hid three of its seven steps; a wide table with fewer lines than the list beside it shares halves
    expect(sizes(pagePlan([part("table", 3, { columns: 3 }), part("checklist", 7)]))).toEqual([
      [0, 6, 3],
      [1, 6, 3],
    ]);
    expect(sizes(pagePlan([part("table", 9, { columns: 3 }), part("checklist", 7)]))).toEqual([
      [0, 8, 3],
      [1, 4, 3],
    ]);
  });

  it("gives the part that matters most the lead, and a long list the column beside it", () => {
    // played (flat, UI night): a strip of five dots took two thirds of the page and the table two rows
    const plan = pagePlan([part("table", 3, { weight: "aside" }), part("checklist", 9), part("table", 5, { weight: "primary", columns: 3 })]);
    expect(sizes(plan)).toEqual([
      [2, 8, 2],
      [1, 4, 3],
      [0, 8, 1],
    ]);
  });

  it("sizes an overview by what it holds, and lays it across one row when three parts stand under it", () => {
    // a dashboard is one figure and a range: one row, the table under it two
    expect(sizes(pagePlan([overview("dashboard"), part("table", 9, { columns: 4 })]))).toEqual([
      [0, 12, 1],
      [1, 12, 2],
    ]);
    // a full collage beside the long checklist: the column beside it, the rest under it
    expect(sizes(pagePlan([overview("collage", 16), part("checklist", 12), part("timeline", 3)]))).toEqual([
      [0, 8, 2],
      [1, 4, 3],
      [2, 8, 1],
    ]);
    // played (wedding, UI night): a second long list under the collage stood one row tall, "11 more" alone
    expect(sizes(pagePlan([overview("collage", 9), part("table", 9, { columns: 2 }), part("timeline", 11)]))).toEqual([
      [0, 12, 1],
      [1, 6, 2],
      [2, 6, 2],
    ]);
    // played (wedding, trip): three lists stood a row tall each, showing only "11 more"
    expect(sizes(pagePlan([overview("collage", 16), part("table", 12), part("timeline", 11), part("checklist", 12)]))).toEqual([
      [0, 12, 1],
      [1, 4, 2],
      [2, 4, 2],
      [3, 4, 2],
    ]);
    expect(sizes(pagePlan([overview("map")]))).toEqual([[0, 12, 3]]);
    // played (mortgage, UI night): five milestones under a tall board stood one row tall, "5 more" alone; a
    // single list beside a tall overview is its column, however short
    expect(sizes(pagePlan([overview("board", 15), part("timeline", 5)]))).toEqual([
      [0, 8, 3],
      [1, 4, 3],
    ]);
    // measured roomy (the column hides lines beside a side that ends early): halves, the rest under
    expect(sizes(pagePlan([overview("board", 15), part("checklist", 14)], true))).toEqual([
      [0, 6, 3],
      [1, 6, 3],
    ]);
    expect(sizes(pagePlan([overview("collage", 16), part("checklist", 12), part("timeline", 3)], true))).toEqual([
      [0, 6, 2],
      [1, 6, 3],
      [2, 6, 1],
    ]);
    // a wide table stays under it
    expect(sizes(pagePlan([overview("board", 15), part("table", 5, { columns: 4 })]))).toEqual([
      [0, 12, 2],
      [1, 12, 1],
    ]);
  });

  it("stacks her answer over a lone part, the part taking what is left (UI night, critic: the café's rule, then its table)", () => {
    expect(sizes(stackPlan(pagePlan([part("table", 3, { columns: 5 }), part("checklist", 4)])))).toEqual([
      [0, 12, 1],
      [1, 12, 2],
    ]);
    expect(sizes(stackPlan(pagePlan([part("table", 3)])))).toEqual([[0, 12, 3]]);
  });

  it("beside the docked panel, draws two columns at most (UI night, critic: three columns of 460 px)", () => {
    // two columns already: as the page without the panel, a column sharing halves with its lead
    const two = [overview("board", 15), part("timeline", 6), part("table", 5, { columns: 5 })];
    expect(sizes(dockPlan(two))).toEqual([
      [0, 6, 2],
      [1, 6, 3],
      [2, 6, 1],
    ]);
    expect(sizes(dockPlan([part("table", 8, { columns: 5 }), part("checklist", 7)]))).toEqual([
      [0, 6, 3],
      [1, 6, 3],
    ]);
    // three parts under an overview: the overview a row, the timeline a side, the others a row each beside it
    expect(sizes(dockPlan([overview("board", 15), part("checklist", 4), part("timeline", 7), part("table", 5, { columns: 5 })]))).toEqual([
      [0, 12, 1],
      [1, 6, 1],
      [2, 6, 2],
      [3, 6, 1],
    ]);
    expect(Math.max(...dockPlan([part("table", 3), part("checklist", 3), part("timeline", 3)]).map((p) => 12 / p.span))).toBe(2);
    expect(sizes(dockPlan([part("table", 3), part("checklist", 3), part("timeline", 3)]))).toEqual([
      [1, 6, 1],
      [0, 6, 3],
      [2, 6, 2],
    ]);
  });

  it("knows how tall an overview's graphic reads", () => {
    expect(overviewRows(overview("dashboard").overview)).toBe(1);
    expect(overviewRows(overview("collage", 3).overview)).toBe(1);
    expect(overviewRows(overview("collage", 12).overview)).toBe(2);
    expect(overviewRows(undefined)).toBe(2);
  });

  it("on a kept page, gives a part with lines the rows the stage has left, in order", () => {
    // The kept wedding at 1366: its budget, checklist and steps a row each, half the stage empty below.
    const parts = [
      { id: "kept-answer", span: 4, rows: 2 },
      { id: "kept-1", span: 4 },
      { id: "kept-2", span: 4 },
      { id: "kept-3", span: 4 },
    ];
    expect(keptRows(parts, { "kept-1": 10, "kept-2": 7, "kept-3": 8 }, 3)).toEqual({ "kept-1": 3, "kept-2": 3 });
    // one figure keeps its row
    expect(keptRows(parts, { "kept-1": 1, "kept-2": 1, "kept-3": 1 }, 3)).toEqual({});
  });

  it("on a kept page, puts its overview first across the page, with the checklist, and the answer after", () => {
    // The owner: "Blueprint is important for overview together with checklist once user returns."
    const overview = { id: "overview", span: 12 };
    const answer = [{ id: "kept-answer", span: 4, rows: 2 }];
    const lines = [{ id: "kept-slot-list", span: 4 }, { id: "kept-slot-budget", span: 4 }];
    const order = keptOrder(overview, lines, answer, 3);
    expect(order.map((p) => p.id)).toEqual(["overview", "kept-slot-list", "kept-slot-budget", "kept-answer"]);
    expect(order[0]).toEqual({ id: "overview", span: 12, rows: 2 });
    const fit = fitParts(order, 3);
    expect(fit.slots.map((x) => x.id)).toContain("kept-slot-list"); // the checklist stands with it
    expect(keptRows(order, { "kept-slot-list": 9 }, 3)).not.toHaveProperty("overview"); // it keeps its rows
    expect(keptOrder(overview, lines, answer, 2)[0]).toEqual({ id: "overview", span: 12, rows: 1 });
    // played: the wedding kept its route and its budget before its checklist, which stood under "more"
    const kept = keptParts([{ kind: "timeline" }, { kind: "table" }, { kind: "overview" }, { kind: "checklist" }]);
    expect(kept.overview).toEqual({ kind: "overview" });
    expect(kept.parts.map((b) => b.kind)).toEqual(["checklist", "timeline", "table"]);
    expect(keptParts([{ kind: "timeline" }, { kind: "checklist" }]).parts.map((b) => b.kind)).toEqual(["timeline", "checklist"]); // no overview: as composed
    // with no overview, the page stands as it did: the answer first
    expect(keptOrder(undefined, lines, answer, 3).map((p) => p.id)).toEqual(["kept-answer", "kept-slot-list", "kept-slot-budget"]);
  });
});
