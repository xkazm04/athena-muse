// Her own words, coming back from the room, and words that only look like them.

import { describe, expect, it } from "vitest";
import { HERS, lastWords, likeness, repeats, withoutHers, wordsAround } from "./repeats";

const SHE = "Hold on to that thought for a second. I can say it straight, or a little kinder.".split(" ");
const plainly = SHE.map((w) => w.toLowerCase().replace(/[.,]/g, ""));
/** She has said so many of the words. */
const at = (heard: number, before: string[] = []) => ({ progress: () => ({ id: "live", text: SHE, heard }), lately: [...before, ...plainly] });

describe("what she has just said", () => {
  it("reaches back as far as the sound of the other one does, and a little further", () => {
    expect(lastWords(at(10), 0)).toEqual(["i", "can", "say"]);
    expect(lastWords(at(10), 560)).toEqual(["a", "second", "i", "can", "say"]);
  });
  it("goes on in the line before, but not into what nobody has heard yet", () => {
    expect(lastWords(at(1, ["good", "evening"]), 280)).toEqual(["good", "evening", "hold", "on"]);
  });
  it("is what she said last, when she is quiet", () => {
    expect(lastWords({ progress: () => null, lately: ["a", "b", "c", "d"] }, 0)).toEqual(["b", "c", "d"]);
  });
  it("may be looked at around the word she is at", () => {
    expect(wordsAround(at(3), 2)).toEqual(["on", "to", "that", "thought", "for"]);
    expect(wordsAround({ progress: () => null, lately: [] })).toEqual([]);
  });
});

describe("the same words again", () => {
  const said = ["say", "it", "straight", "or", "a", "little", "kinder"];
  it("are hers when they come in the same order", () => {
    expect(repeats("it straight or a", said)).toBe(true);
    expect(repeats("kinder", said)).toBe(true);
    expect(repeats("", said)).toBe(true);
  });
  it("are somebody's when most of them are others, or the only one is too short to tell", () => {
    expect(repeats("say it to my sister", said)).toBe(false);
    expect(repeats("or", said)).toBe(false);
  });
});

describe("how alike two texts are", () => {
  const next = "It costs the same, and it is two minutes further".split(" ");
  it("sees her words behind what was written down wrong", () => {
    expect(likeness("it cost the same and is to minutes", next)).toBeGreaterThan(HERS);
  });
  it("does not see them in what somebody says", () => {
    expect(likeness("wait how much does it cost", next)).toBeLessThan(HERS);
    expect(likeness("one", next)).toBe(0); // too short to say
  });
});

describe("somebody who began into her echo", () => {
  const hers = ["further", "from", "the", "station"];
  it("loses her words at the beginning, also the end of one", () => {
    expect(withoutHers("the station Wait a moment", hers)).toBe("Wait a moment");
    expect(withoutHers("ther from Wait", hers)).toBe("Wait");
  });
  it("keeps everything else", () => {
    expect(withoutHers("Wait at the station", hers)).toBe("Wait at the station");
    expect(withoutHers("the station", null)).toBe("the station");
  });
});
