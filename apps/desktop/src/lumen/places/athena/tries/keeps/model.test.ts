// What the ways to show her memory are drawn from (model.ts): words and accents, sieves and order, pages, the time of a
// thread, the lanes of its marks, what the facts are about, and the rings.

import { describe, expect, it } from "vitest";
import type { MemoryRow } from "../../../../../lib/contract";
import { ALL, bySpace, hasWords, lanesOf, NEWEST, ordered, paged, placeIn, reachOf, ringsOf, sifted, sizeOf, subjectsOf, ticksOf } from "./model";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 28);
const fact = (id: string, line: string, over: Partial<MemoryRow> = {}): MemoryRow => ({ id, space_id: "", kind: "fact", line, created: new Date(NOW - Number(id.replace(/\D/g, "") || 0) * DAY).toISOString(), by: "athena", ...over });
const many = (n: number, over: (i: number) => Partial<MemoryRow> = () => ({})) => Array.from({ length: n }, (_, i) => fact(`m${i}`, `Thing ${i}`, over(i)));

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
    expect([...bySpace(all)].map(([id, rows]) => [id, rows.length])).toEqual([["p", 1]]);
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

describe("through time", () => {
  const oldest = NOW - 1000 * DAY;
  it("stands between the oldest and now, and what is new has more room", () => {
    const at = [0, 7, 30, 365, 1000].map((d) => placeIn(NOW - d * DAY, oldest, NOW));
    expect(at[0]).toBe(1);
    expect(at[4]).toBeCloseTo(0);
    expect([...at].sort((a, b) => b - a)).toEqual(at);
    expect(at[0]! - at[1]!).toBeGreaterThan(at[3]! - at[4]! - 0.1);
  });

  it("marks only the time there is, and no two marks on each other", () => {
    expect(ticksOf(NOW - 40 * DAY, NOW, 0.05).map((x) => `${x.n} ${x.unit}`)).toEqual(["1 week", "1 month"]);
    const all = ticksOf(oldest, NOW, 0.2).map((x) => x.at);
    expect(all.length).toBeGreaterThan(1);
    all.forEach((x, i) => expect((all[i - 1] ?? 1) - x).toBeGreaterThanOrEqual(0.2));
  });

  it("puts what would lie on another beside it", () => {
    expect(lanesOf([0.1, 0.5, 0.9], 0.05, 3)).toEqual([0, 0, 0]);
    expect(new Set(lanesOf([0.5, 0.5, 0.5], 0.05, 3))).toEqual(new Set([0, 1, -1]));
  });
});

describe("what they are about", () => {
  const lines = ["Jana rides a bicycle.", "You mend bicycles on Sunday.", "Your bicycle is red.", "You call Jana on Sunday.", "Jana's train is late.", "You like the train.", "Coffee at nine.", "You drink coffee standing.", "Dr. Veselá answers late.", "You wrote to Dr. Veselá.", "You sleep well.", "You paint walls.", "You sing."];
  const all = lines.map((line, i) => fact(`s${i}`, line));
  const found = subjectsOf(all, 20);
  const of = (word: string) => found.find((s) => s.word === word);

  it("are the words that come back, one or many, and names by their large letter", () => {
    expect(of("bicycle")?.ids.size).toBe(3);
    expect(of("Jana")).toMatchObject({ name: true });
    expect([...of("Jana")!.ids]).toEqual(["s0", "s3", "s4"]);
    expect(of("Veselá")?.name).toBe(true);
    expect(of("coffee")).toMatchObject({ name: false });
    expect(found.map((s) => s.word.toLowerCase())).not.toContain("you");
    expect(of("walls")).toBeUndefined();
  });

  it("are none for a dozen facts, and at most so many", () => {
    expect(subjectsOf(all.slice(0, 12), 20)).toEqual([]);
    expect(subjectsOf(all, 2)).toHaveLength(2);
    expect([sizeOf(1, 40), sizeOf(40, 40)]).toEqual([1, 5]);
  });
});

describe("the rings", () => {
  const at = (n: number) => ringsOf(many(n, (i) => (i % 4 === 0 ? { personal: true } : i % 9 === 0 ? { about: "p" } : {})), 380, 300);
  const away = (d: { x: number; y: number }) => Math.hypot(d.x / 380, d.y / 300);

  it("have every fact once, the nearer the fewer find it", () => {
    for (const n of [0, 5, 200, 1500]) expect(new Set(at(n).dots.map((d) => d.fact.id)).size).toBe(n);
    const { dots } = at(200);
    const far = (r: string) => dots.filter((d) => d.reach === r).map(away);
    expect(Math.max(...far("us"))).toBeLessThan(Math.min(...far("one")));
    expect(Math.max(...far("one"))).toBeLessThan(Math.min(...far("all")));
    expect(Math.max(...dots.map(away))).toBeLessThanOrEqual(1);
  });

  it("begin with the newest at the top, and five stand on one circle", () => {
    const { dots } = ringsOf(many(5), 380, 300);
    expect(dots[0]!.x).toBeCloseTo(0);
    expect(dots[0]!.y).toBeLessThan(0);
    expect(new Set(dots.map((d) => away(d).toFixed(3))).size).toBe(1);
  });
});
