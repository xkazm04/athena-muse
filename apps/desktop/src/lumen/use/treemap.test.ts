// @vitest-environment node
// The collage's treemap (treemap.tsx) and the units a table's head gives its numbers (format.ts): pure, so
// the areas and the words are checked without drawing. Fixtures invented.
import { describe, expect, it } from "vitest";
import { currencyOfHead, rough, unitOfHead } from "./format";
import { folded, squarify, treemap } from "./treemap";

const area = (b: { w: number; h: number }) => b.w * b.h;

describe("a collage's treemap", () => {
  it("fills its box, each tile's area its share of the money, as square as it lays them", () => {
    const box = { x: 0, y: 0, w: 600, h: 200 };
    const boxes = squarify([5900, 2500, 1600, 1200, 900], box);
    const total = 5900 + 2500 + 1600 + 1200 + 900;
    boxes.forEach((b, n) => expect(area(b)).toBeCloseTo((area(box) * [5900, 2500, 1600, 1200, 900][n]!) / total, 3));
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(600.001);
      expect(b.y + b.h).toBeLessThanOrEqual(200.001);
    }
    expect(Math.max(...boxes.map((b) => Math.max(b.w / b.h, b.h / b.w)))).toBeLessThan(4);
    expect(squarify([], box)).toEqual([]);
    expect(squarify([1], { ...box, w: 0 })).toEqual([{ x: 0, y: 0, w: 0, h: 0 }]);
  });

  it("keeps a group's lines side by side in its group's place, in the order they were given", () => {
    const tiles = [
      { price: 2500, group: "Venue" },
      { price: 5900, group: "Food" },
      { price: 1400, group: "Food" },
      { price: 600, group: "Venue" },
    ];
    const { boxes, tint } = treemap(tiles, { x: 0, y: 0, w: 400, h: 300 });
    expect(tint).toEqual([0, 1, 1, 0]);
    const food = boxes[1]!;
    const drinks = boxes[2]!;
    const venue = boxes[0]!;
    // the two food lines share one rectangle that the venue's lines do not enter
    const inside = (b: typeof food, o: typeof food) => !(b.x >= o.x + o.w - 0.001 || o.x >= b.x + b.w - 0.001 || b.y >= o.y + o.h - 0.001 || o.y >= b.y + b.h - 0.001);
    expect(inside(food, venue) || inside(drinks, venue)).toBe(false);
    expect(boxes.reduce((s, b) => s + area(b), 0)).toBeCloseTo(400 * 300, 3);
  });
});

describe("the smallest lines of a collage", () => {
  const tile = (id: string, price: number, currency = "EUR") => ({ id, label: id, item: id, price, currency });
  const words = (n: number) => `${n} smaller lines`;

  // nine lines, as the wedding's: past FOLD_FROM (8) the smallest may fold
  const nine = [tile("venue", 5900), tile("food", 2500), tile("drink", 2200), tile("photos", 1800), tile("rings", 900), tile("cake", 300), tile("flowers", 350), tile("fees", 200), tile("cards", 100)];

  it("fold into one tile that says how many and what they cost, the rest in their order (UI night: tiles with a price and no words)", () => {
    const { shown, into } = folded(nine, 2, words);
    expect(into.map((x) => x.id)).toEqual(["cards", "fees"]);
    expect(shown.map((x) => x.label)).toEqual(["venue", "food", "drink", "photos", "rings", "cake", "flowers", "2 smaller lines"]);
    expect(shown.at(-1)).toMatchObject({ price: 300, currency: "EUR" });
  });

  it("fold only past eight lines, and never into more than the smallest line named beside it (UI night, the last critic: '5 smaller lines €5,300', the collage's second tile)", () => {
    expect(folded(nine.slice(0, 8), 3, words).into).toEqual([]);
    // five would fold 1,850 beside photos' 1,800: the fold stops where it is no larger than the line next
    // to it, here two lines, 300 beside the cake's 300
    const { into, shown } = folded(nine, 5, words);
    expect(into.map((x) => x.id)).toEqual(["cards", "fees"]);
    expect(shown.at(-1)!.price).toBeLessThanOrEqual(Math.min(...shown.slice(0, -1).map((x) => x.price!)));
  });

  it("fold none below two, never every line, and add no sum across currencies", () => {
    const mixed = [...nine.slice(0, 7), tile("b", 20, "CZK"), tile("a", 10)];
    expect(folded(mixed, 1, words).into).toEqual([]);
    expect(folded(mixed, 2, words).shown.at(-1)?.price).toBeUndefined();
  });
});

describe("the unit a table's head gives its numbers", () => {
  it("reads a currency from a sign or a code, and none when it names two or none", () => {
    expect(currencyOfHead("Amount (€)")).toBe("EUR");
    expect(currencyOfHead("Cost, CZK")).toBe("CZK");
    expect(currencyOfHead("Estimate (USD)")).toBe("USD");
    expect(currencyOfHead("Price ($)")).toBeUndefined(); // a sign two currencies share names none
    expect(currencyOfHead("EUR or CZK")).toBeUndefined();
    expect(currencyOfHead("VAT")).toBeUndefined(); // three capitals that are no currency
    // a head that scales its money writes no amount: 9.2 under "million CZK" is no "CZK 9.20" (UI night)
    expect(currencyOfHead("Price (million CZK)")).toBeUndefined();
    expect(currencyOfHead("Cost, CZK m")).toBeUndefined();
    expect(currencyOfHead("Budget ('000 EUR)")).toBeUndefined();
    expect(currencyOfHead("Price (CZK)")).toBe("CZK");
    expect(unitOfHead("Effect on your price, % (rough)")).toBe("percent");
    expect(unitOfHead("Guests")).toBeUndefined();
  });

  it("says an estimate to three figures, the exact one kept for its tooltip", () => {
    expect(rough(11111391, "CZK").replace(/\s/g, " ")).toBe("CZK 11,100,000");
    expect(rough(205767, "CZK").replace(/\s/g, " ")).toBe("CZK 206,000");
    expect(rough(1234)).toBe("1,230");
  });
});
