import { describe, expect, it } from "vitest";
import { settled } from "./rail";

describe("the projects in the bar", () => {
  const all = ["a", "b", "c", "d", "e", "f", "g"];

  it("fills by use the first time", () => {
    expect(settled([], null, all)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("keeps every place when one of them is visited", () => {
    const rail = settled([], null, all);
    expect(settled(rail, "d", ["d", "a", "b", "c", "e", "f", "g"])).toEqual(rail);
  });

  it("gives one from More the place of the one used longest ago, and moves no other", () => {
    expect(settled(["c", "a", "b", "e", "d"], "g", ["g", "a", "b", "c", "d", "e", "f"])).toEqual(["c", "a", "b", "g", "d"]);
  });

  it("closes the gap of one that is gone, and fills the end", () => {
    expect(settled(["a", "x", "c"], null, all)).toEqual(["a", "c", "b", "d", "e"]);
  });
});
