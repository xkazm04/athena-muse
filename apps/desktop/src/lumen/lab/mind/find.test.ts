import { describe, expect, it } from "vitest";
import { bare, findIn } from "./find";
import { aLab, aPoint } from "./testing/designs";
import { treeOf } from "./tree";

const lab = aLab({
  points: [aPoint("x", "a", { name: "Pay by card", text: "At the café" }), aPoint("y", "a", { name: "Žluťoučký kůň", text: "" }), aPoint("z", "b", { name: "Cafe in the hall", text: "Open late" }), aPoint("o", "b", { name: "Closed", text: "On Sunday" })],
});

describe("what fits", () => {
  const tree = treeOf(lab);
  it("is found without accents and case, names before texts, all of the words in any order", () => {
    expect(findIn(tree, "CAFÉ")).toEqual(["z", "x"]);
    expect(findIn(tree, "kun zlut")).toEqual(["y"]);
    expect(findIn(tree, "card cafe")).toEqual(["x"]);
    expect(findIn(tree, "nowhere")).toEqual([]);
    expect(findIn(tree, "  ")).toEqual([]);
  });
  it("is found in Arabic without its marks", () => {
    expect(bare("أُحِبُّ")).toBe(bare("احب"));
    expect(bare("مدرسة")).toBe(bare("مدرسه"));
    expect(bare("Łódź Straße")).toBe("lodz strasse");
  });
});
