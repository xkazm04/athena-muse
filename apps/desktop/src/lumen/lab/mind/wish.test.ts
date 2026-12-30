import { describe, expect, it } from "vitest";
import { ar } from "../../locale/ar";
import { en } from "../../locale/en";
import { aLab, aPoint, DESIGNS } from "./testing/designs";
import { DIRECTOR, FIRST, FORTY, FRESH, LABS, SECOND, told } from "./testing/wishes";
import { nearOf, waitingIn, wishOf, type Around } from "./wish";

const said = (design: string, words: string, around: Around = { ask: "k" }) => told(wishOf(words, LABS[design]!, around));

/** Known, and left: a name that is also an order for the design is shown, and one click sends it to her after all. */
const MISSED = new Set(["Show the lamps"]);

describe("the sentences", () => {
  const all = [...FIRST, ...SECOND, ...FRESH, ...DIRECTOR];
  it("are many, and half of them are no wish", () => {
    expect(all.length).toBeGreaterThanOrEqual(120);
    expect(all.filter((r) => r[2] === "-").length * 2).toBeGreaterThanOrEqual(all.length);
  });
  it.each(all.filter((r) => !MISSED.has(r[1])))("%s: %s", (design, words, wish) => expect(said(design, words)).toBe(wish));
  it("misses what it is known to miss, and no more is hidden", () => {
    for (const [design, words, wish] of all.filter((r) => MISSED.has(r[1]))) expect(said(design, words)).not.toBe(wish);
  });
});

it("the last ones taken in, and what only sounds like them", () => {
  for (const [words, wish] of [
    ["go back a step", "back"],
    ["make it larger", "in"],
    ["give me the full view", "whole"],
    ["عودي خطوة", "back"],
    ["اجعليها أكبر", "in"],
    ["أعطيني العرض الكامل", "whole"],
    ["Make it larger than the old oven", "-"],
    ["Go back a step on the price", "-"],
    ["The previous question was wrong", "-"],
  ] as const)
    expect([words, said("bakery", words)]).toEqual([words, wish]);
  const one = LABS.bakery!.points[0]!.id;
  for (const words of ["previous question", "السؤال السابق"]) {
    expect(said("bakery", words, { ask: "k", answered: [one] })).toBe(`show near ${one}`);
    expect(said("bakery", words)).toBe("back");
  }
});

it("of the forty, what is still missed goes to her: no other place is shown for it", () => {
  const missed = FORTY.map(([design, words, wish]) => ({ words, wish, got: said(design, words) })).filter((r) => r.wish !== r.got);
  expect(missed.map((r) => r.words)).toEqual(["I'd like a look at the money", "get me the hand basin", "too close", "too far", "show me the bit about stolen machines"]);
  expect(missed.filter((r) => r.got !== "-")).toEqual([]);
});

describe("what a design says is no wish", () => {
  it("not a name, not a text, not a question of hers", () => {
    const taken = Object.values(DESIGNS).flatMap((lab) =>
      [lab.sentence, ...lab.areas.flatMap((a) => [a.name, a.about]), ...lab.points.flatMap((p) => [p.name, p.text]), ...lab.links.map((l) => l.why), ...lab.asks.flatMap((a) => [a.ask, a.why, ...a.options.flatMap((o) => [o.label, o.says])])].filter((words) => wishOf(words, lab, { ask: "k" })),
    );
    expect(taken).toEqual([]);
  });
});

describe("names", () => {
  it("every area and decision is found by its whole name, unless another has the same", () => {
    const lost = Object.values(DESIGNS).flatMap((lab) =>
      [...lab.areas, ...lab.points].filter((x) => {
        const w = wishOf(`show ${x.name}`, lab);
        return !w || !("ids" in w) || !w.ids.includes(x.id);
      }).map((x) => x.name),
    );
    expect(lost).toEqual([]);
  });
  it("an area comes before a decision that has the word too", () => {
    const lab = aLab({ points: [aPoint("p", "b", { name: "Money for people" })] });
    expect(told(wishOf("show the money", lab))).toBe("show area a");
    expect(told(wishOf("show the decision about money", lab))).toBe("show near p");
  });
  it("what was taken out has no name any more", () => {
    const lab = aLab({ points: [aPoint("p", "b", { name: "The red door", state: "out" })] });
    expect(wishOf("show the red door", lab)).toBeNull();
  });
  it("after she asked which, a name or a number alone answers, and nothing else does", () => {
    const which = { ids: ["p_oven_offer", "p_oven_next_day"], read: false };
    expect(said("bakery", "the second one", { which })).toBe("show near p_oven_next_day");
    expect(said("bakery", "20,000 at most", { which })).toBe("show near p_oven_offer");
    expect(said("bakery", "the last one", { which: { ...which, read: true } })).toBe("read p_oven_next_day");
    expect(said("bakery", "the third one", { which })).toBe("-");
    expect(said("bakery", "the second one")).toBe("-");
  });
});

describe("the two views, a place to step into, and something new", () => {
  const at = (words: string, around: Around = {}) => wishOf(words, LABS.bakery!, around);
  it("there and back, and into a place and out of it", () => {
    for (const words of ["From above", "show me everything from above", "Can you show it from above?", "من الأعلى"]) expect(at(words)).toEqual({ as: "view", view: "above" });
    expect(at("back to the map", { above: true })).toEqual({ as: "view", view: "canvas" });
    expect(at("back to the map")).toEqual({ as: "whole" });
    expect(at("go into the money")).toEqual({ as: "into", id: "a_money" });
    expect(at("step out")).toEqual({ as: "into", id: null });
    expect(at("a little further left")).toEqual({ as: "move", x: -1, y: 0 });
  });
  it("next is a wish only while something is gone through", () => {
    expect(at("next")).toBeNull();
    expect(at("next", { goes: true })).toEqual({ as: "next", by: 1 });
    expect(at("the one before", { goes: true })).toEqual({ as: "next", by: -1 });
  });
  it("what something new touches is a wish while there is such a thing, and it is taken only where it is seen", () => {
    const words = ["what does it touch", "show me what has to change", "take me through it", "take it", "leave this out"];
    expect(words.map((w) => at(w))).toEqual([null, null, null, null, null]);
    expect(words.map((w) => at(w, { impact: true })?.as)).toEqual(["touches", "touches", "tour", undefined, undefined]);
    expect(words.map((w) => at(w, { impact: true, above: true })?.as)).toEqual(["touches", "touches", "tour", "take", "out"]);
    expect(at("take it back", { impact: true, above: true })).toEqual({ as: "undo" });
  });
  it("a thought in such words is a thought", () => {
    const all: Around = { impact: true, above: true, goes: true };
    for (const words of ["Take it, but only on weekdays", "next year we open a second shop", "What does it touch in the contract with the landlord?", "leave it to the night baker", "Left of the door stands the oven", "go into debt for the oven"]) expect([words, at(words, all)]).toEqual([words, null]);
  });
});

describe("how near, and what waits", () => {
  const lab = aLab({ points: [aPoint("p", "a"), aPoint("q", "a", { state: "draft" }), aPoint("r", "b")], clashes: [{ id: "c", a: "p", b: "r", why: "" }] });
  it("one decision is near, one area an area, several areas the whole", () => {
    expect(nearOf(lab, ["p"])).toBe("near");
    expect(nearOf(lab, ["a"])).toBe("area");
    expect(nearOf(lab, ["p", "q"])).toBe("area");
    expect(nearOf(lab, ["p", "r"])).toBe("whole");
  });
  it("her question, a clash and the drafts wait", () => {
    expect(waitingIn(lab, "k")).toEqual(["ask:k", "p", "r", "q"]);
    expect(waitingIn(aLab(), null)).toEqual([]);
    expect(told(wishOf("show me your question", lab, {}))).toBe("-");
  });
  it("what only they can decide is gone through one after the other, her question first", () => {
    const open = aLab({ points: [aPoint("p", "a", { open: true })] });
    for (const words of ["What do I still have to decide?", "ماذا علي ان اقرر"]) expect(wishOf(words, open)).toEqual({ as: "decide", which: "open" });
    expect(wishOf("what do I have to decide", open, { ask: "k" })).toMatchObject({ as: "waits" });
    // where they are too many for one look they are gone through all the same
    const many = aLab({ points: Array.from({ length: 41 }, (_, i) => aPoint(`d${i}`, "a", { state: "draft" })) });
    expect(wishOf("what do I have to decide", many, { ask: "k" })).toEqual({ as: "decide", which: "drafts" });
    // that one is for her: she says why
    expect(wishOf("what next?", open)).toBeNull();
  });
});

describe("the words on the map's own buttons are wishes too", () => {
  it.each([
    ["lab.mind.depth.1", "depth 1"],
    ["lab.mind.depth.2", "depth 2"],
    ["lab.mind.depth.3", "depth 3"],
    ["lab.mind.whole", "whole"],
    ["lab.mind.undo", "undo"],
    ["lab.map.view.above", "view"],
  ] as const)("%s", (key, wish) => {
    for (const words of [en[key], ar[key]]) expect(told(wishOf(words as string, aLab()))).toBe(wish);
  });
});
