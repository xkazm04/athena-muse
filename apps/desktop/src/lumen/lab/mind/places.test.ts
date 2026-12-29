import { describe, expect, it } from "vitest";
import { chance, between } from "./testing/designs";
import { placesOf, type Came } from "./places";

const at = (id: string, x: number, y: number, counts = 1): Came => ({ id, x, y, w: 100, h: 20, counts });

describe("the places of what an answer brought", () => {
  it("is one where all of it fits in a view", () => {
    expect(placesOf([at("a", 0, 0), at("b", 300, 200)], 500, 400)).toEqual([["a", "b"]]);
  });
  it("begins where most of it landed, what is new before what only changed", () => {
    const all = [at("far", -2000, 0, 0.3), at("old", -1990, 60, 0.3), at("new", 0, 0), at("next", 0, 90), at("one", 2000, 0, 1.01)];
    expect(placesOf(all, 500, 400)).toEqual([["new", "next"], ["one"], ["far", "old"]]);
  });
  it("leaves nothing out and names nothing twice, and each fits in a view", () => {
    const r = chance(4);
    for (let i = 0; i < 60; i++) {
      const all = Array.from({ length: 1 + Math.floor(r() * 25) }, (_, k) => at(`p${k}`, between(r, -1500, 1500), between(r, -900, 900)));
      const places = placesOf(all, 900, 500);
      expect(places.flat().sort()).toEqual(all.map((b) => b.id).sort());
      for (const ids of places) {
        const here = all.filter((b) => ids.includes(b.id));
        expect(Math.max(...here.map((b) => b.x + b.w)) - Math.min(...here.map((b) => b.x))).toBeLessThanOrEqual(900);
        expect(Math.max(...here.map((b) => b.y + b.h)) - Math.min(...here.map((b) => b.y))).toBeLessThanOrEqual(500);
      }
    }
  });
  it("keeps one that is larger than a view", () => {
    expect(placesOf([at("wide", 0, 0)], 50, 50)).toEqual([["wide"]]);
  });
});
