// What the views read from a design: its links followed all the way, what a choice would do, and what a change
// leaves to be looked at again.

import { describe, expect, it } from "vitest";
import type { Lab, LabChange, LabChanged, LabRound } from "../../../lib/contract";
import labs from "../testing/labs.json";
import { againOf, readRounds, type Again } from "./again";
import { pieces, reads, turnsOf } from "./before";
import { nameOnMap, reword, said, thoughtOf } from "./hand";
import { rowsOf, type ListOf } from "./names";
import { reachOf } from "./reach";
import { apart, wouldOf } from "./would";

const point = (id: string, area = "a") => ({ id, area, name: id, text: "", state: "kept" as const, origin: "person" as const, at_rev: 1 });
const lab = (ids: string, links: string, out: string[] = []): Lab =>
  ({ points: [...ids].map((id) => point(id)), links: links.split(" ").filter(Boolean).map((l) => ({ point: l[0]!, on: l[1]!, why: "" })), out: out.map((id) => ({ id, name: id, why: "" })), areas: [], ideas: [], clashes: [], asks: [] }) as unknown as Lab;
const whole = (labs as unknown as { whole: Lab }).whole;

describe("reach", () => {
  it("puts each point just above the highest it rests on", () => {
    const r = reachOf(lab("abcde", "ba cb da dc"));
    expect(Object.fromEntries(r.layer)).toEqual({ a: 0, b: 1, c: 2, d: 3, e: 0 });
    expect(r.layers).toBe(4);
    expect(Object.fromEntries(r.weight)).toEqual({ a: 3, b: 2, c: 1, d: 0, e: 0 });
    expect([...r.alone]).toEqual(["e"]);
  });

  it("holds a ring on one layer and never runs in circles", () => {
    const r = reachOf(lab("abcd", "ab bc ca da ad"));
    expect(new Set(r.layer.values())).toEqual(new Set([0]));
    expect([...r.weight.values()]).toEqual([3, 3, 3, 3]);
    const above = reachOf(lab("xabcy", "ax ab bc ca yb"));
    expect(Object.fromEntries(above.layer)).toEqual({ x: 0, a: 1, b: 1, c: 1, y: 2 });
  });

  it("leaves out a link to something that is not there", () => {
    expect(reachOf(lab("ab", "az zb")).alone.size).toBe(2);
  });

  it("reads the large design of the tests", () => {
    const r = reachOf(whole);
    expect(r.layer.size).toBe(whole.points.length);
    expect(Math.max(...r.weight.values())).toBeGreaterThan(20);
    for (const l of whole.links) expect(r.layer.get(l.point)!).toBeGreaterThanOrEqual(r.layer.get(l.on)!);
  });
});

describe("what a choice would do", () => {
  it("says what each one says now beside what it would say, and why one goes", () => {
    const bare = lab("abc", "");
    const d = { ...bare, points: bare.points.map((x) => (x.id === "b" ? { ...x, text: "They stay a year." } : x)) };
    const would = wouldOf(d, reachOf(d), [
      { do: "point_change", id: "a", name: "The keeper" },
      { do: "point_change", id: "b", text: "They stay a year. Nobody goes earlier." },
      { do: "point_out", id: "c", why: "The boat does it." },
      { do: "point_add", id: "n", area: "a", name: "A boat", text: "It comes on Fridays." },
    ]);
    const words = (of: { words: string }[]) => of.map((w) => w.words).join(" ");
    expect(turnsOf(d, would).map((x) => [x.id, x.name, x.how, words(x.was), words(x.now)])).toEqual([
      ["a", "", "changes", "a.", "The keeper."],
      ["b", "b", "changes", "They stay a year.", "Nobody goes earlier."],
      ["c", "c", "goes", "", "The boat does it."],
      ["n", "A boat", "comes", "", "It comes on Fridays."],
    ]);
  });

  it("names what it brings, what it takes and what needs another look", () => {
    const d = lab("abcd", "ba cb db");
    const w = wouldOf(d, reachOf(d), [
      { do: "point_add", id: "n", area: "a", name: "New", text: "" },
      { do: "link", point: "n", on: "b", why: "" },
      { do: "point_out", id: "a", why: "" },
    ]);
    expect(w.adds).toEqual([{ id: "n", name: "New", text: "", area: "a", on: ["b"] }]);
    expect([...w.outs]).toEqual(["a"]);
    expect(w.again).toEqual(["b"]);
    expect(w.further.sort()).toEqual(["c", "d"]);
  });

  it("gives what comes a name of its own where the design has that one, in every change after it and in lists that belong together", () => {
    const d = lab("ab", "ba");
    const lists: LabChange[][] = [[{ do: "point_add", id: "a", area: "z", name: "New", text: "" }], [{ do: "link", point: "a", on: "b", why: "" }]];
    expect(apart(d, lists)).toEqual([[{ do: "point_add", id: "a~new", area: "z", name: "New", text: "" }], [{ do: "link", point: "a~new", on: "b", why: "" }]]);
    expect(wouldOf(d, reachOf(d), lists.flat()).adds).toEqual([{ id: "a~new", name: "New", text: "", area: "z", on: ["b"] }]);
    // what the design has is still meant where nothing of that name comes
    expect(wouldOf(d, reachOf(d), [{ do: "point_out", id: "a", why: "" }]).outs).toEqual(new Set(["a"]));
  });
});

describe("a thought", () => {
  it("is taken whole: a long one gets a short name that says it was cut, and keeps all its words", () => {
    expect(said("  The cat   stays outside ")).toEqual({ name: "The cat stays outside" });
    const long = "Reception prints tomorrow's list at five, in case the line is down in the morning";
    const { name, text } = said(long);
    expect([name, text]).toEqual(["Reception prints tomorrow's list at five…", long]);
    expect(said("a".repeat(120)).name).toHaveLength(44);
  });

  it("is one text: what is not in the new words is gone, headline and sentence", () => {
    const long = "The night baker trains one person before anybody leaves for good";
    const short = { id: "p", name: "One person is trained", text: "One person is trained" };
    const cut = { id: "p", ...said(long) } as { id: string; name: string; text: string };
    const more = { id: "p", name: "No lease yet", text: "We sign once the permit is there." };
    expect([thoughtOf(short), thoughtOf(cut), thoughtOf(more)]).toEqual(["One person is trained", long, "No lease yet\nWe sign once the permit is there."]);
    expect(reword(short, "Two people are trained")).toEqual({ do: "point_change", id: "p", name: "Two people are trained", text: "Two people are trained" });
    const two = long.replace("one person", "two people");
    for (const p of [short, cut, more]) expect(reword(p, two)).toEqual({ do: "point_change", id: "p", name: "The night baker trains two people before…", text: two });
    expect(reword(more, "No lease before May")).toEqual({ do: "point_change", id: "p", name: "No lease before May", text: "No lease before May" });
    expect(reword(more, "No lease before May\nThe permit comes in April.")).toEqual({ do: "point_change", id: "p", name: "No lease before May", text: "The permit comes in April." });
    expect(reword(more, `${long}\nThe permit comes in April.`)).toEqual({ do: "point_change", id: "p", name: "The night baker trains one person before…", text: `${long} The permit comes in April.` });
    expect([reword(more, ` ${thoughtOf(more)} `), reword(cut, long), reword(short, "  ")]).toEqual([null, null, null]);
  });

  it("stands whole on the map where only its name had to be cut", () => {
    const words = "Reception prints tomorrow's list at five, in case the line is down";
    expect(nameOnMap(said(words) as { name: string; text: string })).toBe(words);
    const long = `${words}, and puts it on the desk of every clinic before anybody goes home`;
    expect(nameOnMap(said(long) as { name: string; text: string })).toBe(said(long).name);
    expect(nameOnMap({ name: "No lease yet", text: "We sign later." })).toBe("No lease yet");
  });
});

describe("the names behind a number", () => {
  const d = { ...lab("abcd", "ba cb"), areas: [{ id: "a", name: "A", about: "", hue: 120, state: "kept" }] } as unknown as Lab;
  const names = (which: ListOf, again: Again = new Map()) => rowsOf(d, reachOf(d), again, which).map((a) => [a.area?.id ?? null, a.rows.map((r) => r.id)]);
  it("are all there, by area in the order of the design, with what each has to do with", () => {
    expect(names("loose")).toEqual([["a", ["d"]]]);
    expect(names("again", new Map([["b", ["a"]], ["c", ["a"]]])).flatMap(([, ids]) => ids)).toEqual(["b", "c"]);
    expect(names({ title: "Three", ids: ["c", "a", "nobody"] }).flatMap(([, ids]) => ids).sort()).toEqual(["a", "c"]);
    expect(rowsOf(d, reachOf(d), new Map([["b", ["a"]]]), "again")[0]!.rows[0]!.about).toEqual(["a"]);
  });
});

describe("look again", () => {
  const round = (n: number, changed: [string, LabChanged["what"]][], more: Partial<LabRound> = {}): LabRound => ({ id: `r${n}`, n, at: "", source: "hand", changed: changed.map(([id, what]) => ({ id, what })), ...more });
  const marks = (d: Lab, rounds: LabRound[]) => Object.fromEntries(againOf(d, reachOf(d), rounds));
  const d = lab("abc", "ba cb");

  it("marks what rests directly on a changed point, and goes on only when that one changes too", () => {
    expect(marks(d, [round(5, [["a", "changed"]])])).toEqual({ b: ["a"] });
    expect(marks(d, [round(6, [["b", "changed"]]), round(5, [["a", "changed"]])])).toEqual({ c: ["b"] });
  });

  it("is over once the person says it still holds, until the next change", () => {
    const holds = round(6, [["b", "kept"]]);
    expect(marks(d, [holds, round(5, [["a", "changed"]])])).toEqual({});
    expect(marks(d, [round(7, [["a", "changed"]]), holds, round(5, [["a", "changed"]])])).toEqual({ b: ["a"] });
    // taken back, it waits again; standing again, it is over again
    expect(marks(d, [round(7, [], { source: "undo", of: "r6" }), { ...holds, taken_back: true }, round(5, [["a", "changed"]])])).toEqual({ b: ["a"] });
    expect(marks(d, [round(8, [["b", "changed"]], { source: "again", of: "r7" }), round(7, [], { source: "undo", of: "r6", taken_back: true }), holds, round(5, [["a", "changed"]])])).toEqual({});
  });

  it("asks for no look when the words stayed, and knows what they were before", () => {
    const now = d.points[0]!; // "a", as it stands
    const was = (text: string) => ({ name: now.name, text });
    const worded = (n: number, text: string): LabRound => ({ ...round(n, []), changed: [{ id: "a", what: "changed", was: was(text) }] });
    // moved to another area: it says what it said
    expect(marks(d, [worded(5, now.text)])).toEqual({});
    // reworded in round 5 and moved in round 6
    const rounds = [worded(6, now.text), worded(5, "Before.")];
    expect(marks(d, rounds)).toEqual({ b: ["a"] });
    expect(readRounds(d, reachOf(d), rounds).was.get("a")).toEqual(was("Before."));
  });

  it("gives only what differs", () => {
    const p = (text: string, name = "Prices stay") => ({ name, text });
    expect(reads(p("They stay for a year. Dr. Weiss agrees."), p("They stay for two years. Dr. Weiss agrees."))).toEqual({ was: "They stay for a year.", now: "They stay for two years." });
    expect(reads(p("Same.", "Old name"), p("Same.", "New name"))).toEqual({ was: "Old name.", now: "New name." });
    expect(reads(p("Same."), p("Same.  "))).toBeNull();
    expect(reads(p("One. Two."), p("One. Two. Three."))).toEqual({ was: "", now: "Three." });
    expect(reads(p("Gone now."), null)).toEqual({ was: "Gone now.", now: "" });
    // the words only one side has are marked; a sentence that is new as a whole is not
    expect(pieces("They stay for a year, no more.", "They stay for two years, no more.")).toEqual({
      was: [{ words: "They stay for", own: false }, { words: "a year,", own: true }, { words: "no more.", own: false }],
      now: [{ words: "They stay for", own: false }, { words: "two years,", own: true }, { words: "no more.", own: false }],
    });
    expect(pieces("Rolls are made by hand.", "A bank lends the rest in June.").now).toEqual([{ words: "A bank lends the rest in June.", own: false }]);
    expect(pieces("", "New.")).toEqual({ was: [], now: [{ words: "New.", own: false }] });
  });

  it("knows what rested on something that is out, and forgets a step taken back", () => {
    const gone = lab("bc", "cb", ["a"]);
    const out = round(5, [["a", "out"], ["b", "shaken"]]);
    expect(marks(gone, [out])).toEqual({ b: ["a"] });
    expect(marks(d, [round(6, [], { source: "undo", of: "r5" }), { ...out, taken_back: true }])).toEqual({});
  });
});
