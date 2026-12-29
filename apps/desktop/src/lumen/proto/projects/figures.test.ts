// Every figure stays itself with one star and with many, and the everyday words find theirs.
import { describe, expect, it } from "vitest";
import { FIGURE_NAMES, figureOf, meant, starsIn } from "./figures";

describe.each(FIGURE_NAMES)("the %s", (name) => {
  const figure = figureOf(name);
  it("is drawn on its field, every joint on a line", () => {
    for (const [x, y] of figure.joints) expect(x >= 0 && x <= 1 && y >= 0 && y <= 1).toBe(true);
    expect(new Set(figure.edges.flat())).toEqual(new Set(figure.joints.map((_, i) => i)));
    expect(figure.path.match(/M/g)!.length).toBeGreaterThan(0);
  });
  it("has a place of its own for each of up to forty stars, and none moves when another comes", () => {
    const all = starsIn(figure, 40);
    expect(new Set(all.map((p) => p.map((v) => v.toFixed(3)).join())).size).toBe(40);
    for (const n of [1, 2, 9, 16]) expect(starsIn(figure, n)).toEqual(all.slice(0, n));
  });
});

it("finds the figure an everyday word means, in English and Arabic", () => {
  expect(["Home", "Garden", "Travel", "Books", "Music", "Money", "Health", "Family", "Town", "Study", "Work", "Making"].map(meant)).toEqual(["house", "leaf", "ship", "book", "lyre", "scales", "heart", "tree", "tower", "owl", "hammer", "scissors"]);
  expect(["البيت", "حديقة", "والموسيقى", "المال"].map(meant)).toEqual(["house", "leaf", "lyre", "scales"]);
  expect(meant("Zanzibar")).toBeNull();
});
