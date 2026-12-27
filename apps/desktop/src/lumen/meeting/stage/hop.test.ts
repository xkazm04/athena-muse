// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Box } from "../types";
import { Hop, type Seat } from "./hop";
import type { Lying } from "./painter";

/** It sits at 500 of her picture, 40 to each side and 60 high, on a line at 600; one point is one px. */
const SEAT: Seat = [500, 600, 40, 40, 60];
const LYING: Lying = [0, 0, 1];
const WINDOW = { width: 1280, ratio: 1, calm: false };
const words = (left: number, right: number, bottom = 580): Box => ({ left, right, top: 540, bottom });

const go = (h: Hop, seconds: number, lie: Box | null, how = WINDOW) => {
  let out: [number, number, number] = [0, 0, 0];
  let highest = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    out = h.move(1 / 60, SEAT, LYING, lie, how);
    highest = Math.max(highest, out[1]);
  }
  return { at: out[0], highest };
};

describe("the person's own sign on the line", () => {
  it("stays where it is while no words lie there", () => {
    expect(go(new Hop(), 2, null)).toEqual({ at: 0, highest: 0 });
    expect(go(new Hop(), 2, words(700, 900)).at).toBe(0);
    expect(go(new Hop(), 2, words(300, 900, 530)).at).toBe(0);
  });

  it("hops to the nearer side of the words, over the line", () => {
    const { at, highest } = go(new Hop(), 2, words(480, 900));
    // its right side and some air are left of the words
    expect(at).toBeCloseTo(480 - 22 - 40 - 500, 0);
    expect(highest).toBeGreaterThan(5);
    expect(go(new Hop(), 2, words(200, 520)).at).toBeCloseTo(520 + 22 + 40 - 500, 0);
  });

  it("goes to the other side when there is no room on the nearer one", () => {
    expect(go(new Hop(), 3, words(60, 700)).at).toBeCloseTo(700 + 22 + 40 - 500, 0);
    expect(go(new Hop(), 3, words(60, 1270)).at).toBe(0);
  });

  it("comes back a moment after the words are gone", () => {
    const h = new Hop();
    const { at } = go(h, 2, words(480, 900));
    expect(go(h, 0.6, null).at).toBe(at);
    expect(Math.abs(go(h, 2, null).at)).toBeLessThan(14);
  });

  it("is simply there when little should move", () => {
    const { at, highest } = go(new Hop(), 0.02, words(480, 900), { ...WINDOW, calm: true });
    expect(at).toBeCloseTo(-82, 0);
    expect(highest).toBe(0);
  });
});
