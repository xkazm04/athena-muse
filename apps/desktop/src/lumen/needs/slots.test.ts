// The rows a need's page gives its answer and its parts (needs/slots.ts): the answer keeps only the rows
// its words need, and the parts take the rest.
import { describe, expect, it } from "vitest";
import { answerRows, partOrder, rowsOf } from "./slots";

describe("the rows of a need's page", () => {
  it("gives the answer two rows when its words fit them, beside two or more parts and the asks", () => {
    // At 1920 Sonnet's wedding answer filled a third of its three rows, and three parts shared one row each.
    expect(answerRows({ need: 380, height: 800, gap: 16 }, { parts: 3, asks: true })).toBe(2);
    expect(answerRows({ need: 700, height: 800, gap: 16 }, { parts: 3, asks: true })).toBe(3);
    expect(answerRows({ need: 380, height: 800, gap: 16 }, { parts: 1, asks: true })).toBe(3); // nothing to fill its row
    expect(answerRows({ need: 380, height: 800, gap: 16 }, { parts: 3, asks: false })).toBe(3); // the offer alone would not fit
    expect(answerRows(null, { parts: 3, asks: true })).toBe(3); // not measured yet
  });

  it("gives the parts the rows the answer leaves, the taller to a part with rows", () => {
    expect(rowsOf(["table", "checklist", "timeline"], 3)).toEqual([1, 1, 1]);
    expect(rowsOf(["table", "checklist", "timeline"], 2)).toEqual([2, 1, 1]);
    expect(rowsOf(["table", "checklist"], 2)).toEqual([3, 1]);
    expect(rowsOf(["stat", "list"], 3)).toEqual([1, 2]);
    // beside a shorter answer the first slot is the tall one: a part with rows comes first
    expect(partOrder(["stat", "list", "table"], 2)).toEqual([1, 2, 0]);
    expect(partOrder(["stat", "list", "table"], 3)).toEqual([0, 1, 2]);
    // the trip at 1366: a checklist of 7 took the tall slot and a 14-day route got one row
    expect(partOrder(["checklist", "timeline"], 2, [7, 14])).toEqual([1, 0]);
  });
});
