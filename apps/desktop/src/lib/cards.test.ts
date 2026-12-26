// What a card says of itself: the order the merges of one line are signed in (ADR 0102).

import { describe, expect, it } from "vitest";
import { above, decidedFirst, inTurn, namedRuns } from "./cards";
import type { Card } from "./contract";

const card = (id: string, args: Record<string, unknown> = {}, action = "run_merge"): Card => ({
  id,
  space_id: "s1",
  action: action as Card["action"],
  label: id,
  args,
  state: "waiting",
  created: "2030-01-03T23:30:00Z",
});
const merge = (run: string, ...on: string[]) => card(`card_${run}`, { run, builds_on: on.map((r) => ({ run: r, goal: `Goal ${r}` })) });
const ids = (cards: Card[]) => cards.map((c) => c.id);

describe("a line of merges", () => {
  // as the daemon lists them: the newest first
  const note = card("card_note", {}, "remember");
  const line = [merge("c", "b", "a"), note, merge("b", "a"), merge("a")];

  it("is listed in the order it is signed, at the place of its newest", () => {
    expect(ids(inTurn(line))).toEqual(["card_a", "card_b", "card_c", "card_note"]);
    expect(ids(inTurn([note, merge("b"), merge("a")]))).toEqual(["card_note", "card_b", "card_a"]); // no line
  });

  it("says which card is decided before one, until that one is", () => {
    const [c, , b, a] = line as [Card, Card, Card, Card];
    expect(decidedFirst(c, line)).toBe(a);
    expect(decidedFirst(c, [c, b])).toBe(b);
    expect(decidedFirst(c, [c])).toBeUndefined();
    expect(decidedFirst(a, line)).toBeUndefined();
  });

  it("says which cards stand on one", () => {
    const [c, , b, a] = line as [Card, Card, Card, Card];
    expect(above(a, line)).toEqual([c, b]);
    expect(above(b, line)).toEqual([c]);
    expect(above(c, line)).toEqual([]);
    expect(above(card("x", { run: "a" }, "remember"), line)).toEqual([]);
  });

  it("reads only what a merge's card names", () => {
    expect(namedRuns(merge("b", "a"), "builds_on")).toEqual([{ run: "a", goal: "Goal a" }]);
    expect(namedRuns(merge("b", "a"), "taken_off")).toEqual([]);
    expect(namedRuns(card("x", { builds_on: ["a", null, { run: 1, goal: "g" }] }), "builds_on")).toEqual([]);
    expect(namedRuns(card("x", { builds_on: [{ run: "a", goal: "g" }] }, "portal_act"), "builds_on")).toEqual([]);
  });
});
