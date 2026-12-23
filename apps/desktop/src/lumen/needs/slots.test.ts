// The places a need's page gives its parts (needs/slots.ts): the page only informs, so its parts take the
// whole grid, an overview first across it.
import { describe, expect, it } from "vitest";
import { keptRows, pageSizes } from "./slots";

describe("the places of a need's page", () => {
  it("gives the parts the whole grid, side by side, a figure the narrower beside a part with rows", () => {
    expect(pageSizes(["table"])).toEqual([{ span: 12, rows: 3 }]);
    expect(pageSizes(["table", "checklist"])).toEqual([
      { span: 6, rows: 3 },
      { span: 6, rows: 3 },
    ]);
    expect(pageSizes(["stat", "table"])).toEqual([
      { span: 4, rows: 3 },
      { span: 8, rows: 3 },
    ]);
    expect(pageSizes(["table", "checklist", "timeline"]).map((p) => p.span)).toEqual([4, 4, 4]);
    expect(pageSizes([])).toEqual([]);
  });

  it("puts an overview first, two rows across the page, and the others side by side in the row it leaves", () => {
    expect(pageSizes(["overview", "checklist", "table"])).toEqual([
      { span: 12, rows: 2 },
      { span: 6, rows: 1 },
      { span: 6, rows: 1 },
    ]);
    expect(pageSizes(["overview", "checklist", "table", "timeline"]).map((p) => p.span)).toEqual([12, 4, 4, 4]);
    expect(pageSizes(["overview"])).toEqual([{ span: 12, rows: 3 }]);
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
});
