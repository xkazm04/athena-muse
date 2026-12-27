// One sentence after the other, the first one as soon as it can be.

import { describe, expect, it } from "vitest";
import { sentences } from "./sentences";

describe("a text", () => {
  it("is cut where its sentences end", () => {
    expect(sentences("It is full. The next one is not! Shall I ask?")).toEqual(["It is full.", "The next one is not!", "Shall I ask?"]);
  });
  it("is not cut at a full stop that ends nothing", () => {
    expect(sentences("Ask Dr. Novak at 7. 30 people came, e.g. Mr. Smith.")).toEqual(["Ask Dr. Novak at 7. 30 people came,", "e.g. Mr. Smith."]);
  });
  it("begins early: a long first sentence is cut at a comma after five words, a later one is not", () => {
    expect(sentences("The guesthouse in Kyoto is full, but the one next door has a room for all four nights.")).toEqual(["The guesthouse in Kyoto is full,", "but the one next door has a room for all four nights."]);
    expect(sentences("Good evening. The guesthouse in Kyoto is full, but the one next door has a room.")).toEqual(["Good evening.", "The guesthouse in Kyoto is full, but the one next door has a room."]);
  });
  it("does not get longer than the voice can take at once", () => {
    const long = Array.from({ length: 60 }, (_, i) => (i % 12 ? "word" : "comma,")).join(" ");
    const all = sentences(long);
    expect(all.every((s) => s.length <= 230)).toBe(true);
    expect(all.join(" ")).toBe(long);
  });
  it("may be empty, or end anywhere", () => {
    expect(sentences("  ")).toEqual([]);
    expect(sentences("Good evening")).toEqual(["Good evening"]);
  });
});
