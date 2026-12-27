// @vitest-environment node
import { describe, expect, it } from "vitest";
import { keyWord } from "./relief-word";

describe("the word a wish is about", () => {
  it.each([
    ["Plan my mother's birthday before June", "Birthday"],
    ["Learn to play the piano", "Piano"],
    ["Paint the kitchen", "Kitchen"],
    ["Renovate the small bathroom", "Small bathroom"],
    ["Learn Portuguese for the summer", "Portuguese"],
    ["Garden", "Garden"],
    ["Write a book with my brother", "Book"],
    ["Sort out my grandmother's house and everything in it", "House"],
    ["My daughter's wedding in May", "Wedding"],
    ["Our trip to Norway next summer", "Norway"],
    ["Two weeks in Japan", "Japan"],
    ["Finding a new flat in Prague", "Flat"],
    ["Get the tax return done", "Tax return"],
    ["Get my money back", "Money back"],
    ["Invest in solar panels", "Solar panels"],
    ["I don’t know what to do with my life", "Life"],
    ["Everything", "Everything"],
    ["تنظيم حفل زفاف ابنتي في مايو", "زفاف ابنتي"],
    ["", ""],
    ["?!", ""],
  ])("%s", (wish, word) => {
    expect(keyWord(wish)).toBe(word);
  });

  it("is never longer than the picture is wide", () => {
    const word = keyWord("Understand Donaudampfschifffahrtsgesellschaft");
    expect(word).toHaveLength(16);
    expect(word.endsWith("…")).toBe(true);
  });
});
