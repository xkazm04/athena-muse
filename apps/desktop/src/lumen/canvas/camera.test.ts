import { describe, expect, it } from "vitest";
import { LEAST, MOST, NO_INSETS, around, boxToScreen, boxToWorld, distanceOf, fit, meet, panBy, seen, stop, toScreen, toWorld, zoomAt } from "./camera";
import { flight } from "./flight";
import { between, chance } from "../lab/mind/testing/designs";
import type { Camera, View } from "./types";

const r = chance(7);
const aView = (): View => ({ size: { w: between(r, 500, 2600), h: between(r, 400, 1500) }, insets: { top: between(r, 0, 90), right: between(r, 0, 200), bottom: between(r, 0, 90), left: between(r, 0, 200) }, flip: r() < 0.5 });
const aCamera = (): Camera => ({ x: between(r, -9000, 9000), y: between(r, -9000, 9000), z: Math.exp(between(r, Math.log(LEAST), Math.log(MOST))) });
const many = (n: number, one: () => void) => {
  for (let i = 0; i < n; i++) one();
};

describe("the camera", () => {
  it("comes back to the place it left: to the screen and back", () =>
    many(500, () => {
      const [c, v, p] = [aCamera(), aView(), { x: between(r, -2e4, 2e4), y: between(r, -2e4, 2e4) }];
      const back = toWorld(c, v, toScreen(c, v, p));
      expect(back.x).toBeCloseTo(p.x, 5);
      expect(back.y).toBeCloseTo(p.y, 5);
    }));

  it("shows the world as in a mirror where one reads from right to left, and changes no place in it", () => {
    const [c, v, b] = [{ x: 0, y: 0, z: 0.5 }, { size: { w: 1000, h: 800 }, insets: NO_INSETS }, { x: 100, y: 40, w: 200, h: 80 }];
    expect(boxToScreen(c, v, b)).toEqual({ x: 550, y: 420, w: 100, h: 40 });
    expect(boxToScreen(c, { ...v, flip: true }, b)).toEqual({ x: 350, y: 420, w: 100, h: 40 });
    expect(boxToWorld(c, { ...v, flip: true }, { x: 350, y: 420, w: 100, h: 40 })).toEqual(b);
    // the hand pulls it to where the hand goes
    expect(toScreen(panBy(c, { flip: true }, 30, 0), { ...v, flip: true }, b).x).toBe(480);
  });

  it("keeps the place under the pointer when it zooms, past its ends too", () =>
    many(1000, () => {
      const [c, v] = [aCamera(), aView()];
      const at = { x: between(r, 0, v.size.w), y: between(r, 0, v.size.h) };
      const to = zoomAt(c, v, at, c.z * Math.exp(between(r, -5, 5)));
      expect(to.z).toBeGreaterThanOrEqual(LEAST);
      expect(to.z).toBeLessThanOrEqual(MOST);
      const [was, now] = [toWorld(c, v, at), toWorld(to, v, at)];
      expect(now.x).toBeCloseTo(was.x, 4);
      expect(now.y).toBeCloseTo(was.y, 4);
    }));

  it("moves the ground as far as the hand", () =>
    many(200, () => {
      const [c, v, p] = [aCamera(), aView(), { x: 10, y: 20 }];
      const [was, now] = [toScreen(c, v, p), toScreen(panBy(c, v, 37, -12), v, p)];
      expect(now.x - was.x).toBeCloseTo(37, 5);
      expect(now.y - was.y).toBeCloseTo(-12, 5);
    }));

  it("shows all of a box beside the panels, and never larger than asked", () =>
    many(500, () => {
      const v = aView();
      const b = { x: between(r, -5000, 5000), y: between(r, -5000, 5000), w: between(r, 10, 6000), h: between(r, 10, 4000) };
      const c = fit(b, v, { pad: 20 });
      expect(c.z).toBeLessThanOrEqual(1);
      if (c.z === LEAST) return;
      const s = boxToScreen(c, v, b);
      expect(s.x).toBeGreaterThanOrEqual(v.insets.left + 20 - 0.01);
      expect(s.y).toBeGreaterThanOrEqual(v.insets.top + 20 - 0.01);
      expect(s.x + s.w).toBeLessThanOrEqual(v.size.w - v.insets.right - 20 + 0.01);
      expect(s.y + s.h).toBeLessThanOrEqual(v.size.h - v.insets.bottom - 20 + 0.01);
    }));

  it("sees what is on the screen and the margin around it", () => {
    const v: View = { size: { w: 1000, h: 500 }, insets: NO_INSETS };
    expect(seen({ x: 0, y: 0, z: 0.5 }, v)).toEqual({ x: -1000, y: -500, w: 2000, h: 1000 });
    expect(seen({ x: 0, y: 0, z: 1 }, v, 0.5)).toEqual({ x: -1000, y: -500, w: 2000, h: 1000 });
  });

  it("steps through its stops to both ends and stays there", () => {
    let z = LEAST;
    for (let i = 0; i < 12; i++) z = stop(z, 1);
    expect(z).toBe(MOST);
    for (let i = 0; i < 12; i++) z = stop(z, -1);
    expect(z).toBe(0.1);
  });

  it("does not flicker between two distances at a border", () => {
    for (const border of [0.44, 0.86]) {
      let was = distanceOf(border * 0.9);
      let turns = 0;
      many(400, () => {
        const now = distanceOf(border * between(r, 0.97, 1.03), was);
        if (now !== was) turns++;
        was = now;
      });
      expect(turns).toBeLessThanOrEqual(1);
      expect(distanceOf(border * 1.1, was)).not.toBe(distanceOf(border * 0.9, was));
    }
  });

  it("holds boxes together, and says when two come near", () => {
    expect(around([{ x: -5, y: 0, w: 10, h: 10 }, { x: 20, y: -8, w: 5, h: 5 }])).toEqual({ x: -5, y: -8, w: 30, h: 18 });
    expect(around([])).toEqual({ x: 0, y: 0, w: 0, h: 0 });
    const [a, b] = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 15, y: 0, w: 10, h: 10 }];
    expect([meet(a, b), meet(a, b, 5), meet(a, b, 6)]).toEqual([false, false, true]);
  });
});

describe("a flight", () => {
  it("begins and ends where it should, and stays at a zoom one can see something at", () =>
    many(600, () => {
      const [from, to, v] = [aCamera(), aCamera(), aView()];
      // short ways, long ways, and ways that only zoom
      const k = r();
      if (k < 0.3) [to.x, to.y] = [from.x + between(r, -1, 1), from.y];
      else if (k < 0.4) [to.x, to.y] = [from.x, from.y];
      const way = flight(from, to, v);
      const begun = way.at(0);
      expect(Math.hypot(begun.x - from.x, begun.y - from.y) * from.z).toBeLessThan(0.5);
      expect(begun.z / from.z).toBeCloseTo(1, 4);
      const ends = way.at(1 - 1e-6);
      expect(Math.hypot(ends.x - to.x, ends.y - to.y) * to.z).toBeLessThan(0.5);
      expect(ends.z / to.z).toBeCloseTo(1, 3);
      expect(way.at(1)).toEqual(to);
      expect(way.ms).toBeLessThanOrEqual(900);
      for (let t = 0; t <= 1; t += 0.05) {
        const c = way.at(t);
        expect(Number.isFinite(c.x + c.y + c.z)).toBe(true);
        expect(c.z).toBeGreaterThanOrEqual(LEAST - 1e-9);
        expect(c.z).toBeLessThanOrEqual(MOST + 1e-9);
      }
    }));

  it("takes no time to where one is", () => expect(flight({ x: 4, y: 4, z: 1 }, { x: 4, y: 4, z: 1 }, aView()).ms).toBe(0));
});
