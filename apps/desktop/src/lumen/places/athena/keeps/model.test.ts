// What the table of her memory shows (model.ts): words and accents, sieves and order, and pages.

import { describe, expect, it } from "vitest";
import type { MemoryRow } from "../../../../lib/contract";
import { ALL, hasWords, NEWEST, ordered, paged, reachOf, sifted } from "./model";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 28);
const fact = (id: string, line: string, over: Partial<MemoryRow> = {}): MemoryRow => ({ id, space_id: "", kind: "fact", line, created: new Date(NOW - Number(id.replace(/\D/g, "") || 0) * DAY).toISOString(), by: "athena", ...over });

describe("which facts, and in what order", () => {
  it("finds words without their accents, also in what it was before", () => {
    const f = fact("a", "Klára paints.", { was: { line: "Klára draws.", since: "", until: "" } });
    expect(["klara", "PAINT kl", "draws"].map((w) => hasWords(f, w))).toEqual([true, true, true]);
    expect(hasWords(f, "klara sings")).toBe(false);
  });

  it("sieves by the project, by who finds it, by where it came from and by how it holds", () => {
    const all = [fact("a", "A", { space_id: "p", always: true }), fact("b", "B", { personal: true, by: "person" }), fact("c", "C", { about: "p", was: { line: "D", since: "", until: "" } })];
    const ids = (over: object) => sifted(all, { ...ALL, ...over }).map((f) => f.id);
    expect(all.map(reachOf)).toEqual(["all", "us", "one"]);
    expect([ids({}), ids({ space: "p" }), ids({ reach: "us" }), ids({ by: "person" }), ids({ which: "always" }), ids({ which: "changed" })]).toEqual([["a", "b", "c"], ["a"], ["b"], ["b"], ["a"], ["c"]]);
  });

  it("sorts either way, and of equals the newest is first", () => {
    const all = [fact("m3", "Beta"), fact("m1", "Alpha"), fact("m2", "Beta")];
    const ids = (order: Parameters<typeof ordered>[1]) => ordered(all, order, () => "", () => "").map((f) => f.id);
    expect(ids(NEWEST)).toEqual(["m1", "m2", "m3"]);
    expect(ids({ by: "line", up: true })).toEqual(["m1", "m2", "m3"]);
    expect(ids({ by: "line", up: false })).toEqual(["m2", "m3", "m1"]);
  });

  it("gives a page of so many, and the last one where there are fewer now", () => {
    expect(paged([1, 2, 3, 4, 5], 2, 1)).toEqual({ rows: [3, 4], page: 1, pages: 3, from: 3, to: 4 });
    expect(paged([1, 2, 3], 2, 9)).toMatchObject({ rows: [3], page: 1, from: 3, to: 3 });
    expect(paged([], 2, 0)).toMatchObject({ pages: 1, from: 0, to: 0 });
  });
});
