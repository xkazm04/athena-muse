import { describe, expect, it } from "vitest";
import { boxToScreen } from "../../canvas/camera";
import type { Box, View } from "../../canvas/types";
import { clearOf, inWindow, spotFor } from "./clear";

const view = (flip: boolean): View => ({ size: { w: 1000, h: 800 }, insets: { top: 0, right: 0, bottom: 0, left: 0 }, flip });
const bar: Box = { x: 700, y: 10, w: 250, h: 30 };
const camera = { x: 0, y: 0, z: 0.8 };
const under = (c: typeof camera, v: View, b: Box) => {
  const s = boxToScreen(c, v, b);
  return s.x < bar.x + bar.w && bar.x < s.x + s.w && s.y < bar.y + bar.h && bar.y < s.y + s.h;
};

describe("where the map brings one", () => {
  it.each([false, true])("no words stand under a bar, and one is brought aside as little as that takes (mirrored: %s)", (flip) => {
    const v = view(flip);
    const word: Box = { x: flip ? -480 : 300, y: -490, w: 180, h: 40 };
    expect(under(camera, v, word)).toBe(true);
    const to = clearOf(camera, v, [word], [bar]);
    expect(under(to, v, word)).toBe(false);
    expect(to.z).toBe(camera.z);
    expect(Math.hypot(to.x - camera.x, to.y - camera.y) * camera.z).toBeLessThan(60);
  });

  it("nothing moves where nothing stands under one", () => {
    expect(clearOf(camera, view(false), [{ x: 0, y: 0, w: 100, h: 40 }], [bar])).toBe(camera);
  });

  it("a word at the edge is not cut to free another from a bar", () => {
    const v = view(false);
    // the short way out from under the bar is to the left, where another stands at the edge
    const words = [{ x: 300, y: -490, w: 40, h: 40 }, { x: -620, y: 0, w: 100, h: 40 }];
    expect(words.every((b) => inWindow(camera, v, b))).toBe(true);
    const to = clearOf(camera, v, words, [bar]);
    expect(under(to, v, words[0]!)).toBe(false);
    expect(boxToScreen(to, v, words[1]!).x).toBeGreaterThanOrEqual(0);
  });

  it("what has to stay in sight stays, and then the fewest words are under it", () => {
    const words = [{ x: 300, y: -490, w: 180, h: 40 }];
    expect(clearOf(camera, view(false), words, [bar], (c) => c === camera)).toBe(camera);
  });
});

describe("a name beside its mark", () => {
  const free: Box = { x: 0, y: 0, w: 1000, h: 800 };
  const size = { w: 120, h: 20 };
  const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  it("stands level with it, and gives way to what is written there already", () => {
    expect(spotFor({ x: 500, y: 400 }, size, [], free)).toMatchObject({ x: 509, y: 390 });
    const there = [{ x: 505, y: 380, w: 200, h: 40 }, { x: 300, y: 380, w: 190, h: 40 }];
    const at = spotFor({ x: 500, y: 400 }, size, there, free)!;
    expect(there.some((b) => hits(at, b))).toBe(false);
  });
  it("stays in the window, and is left out where nothing is free", () => {
    const at = spotFor({ x: 990, y: 5 }, size, [], free)!;
    expect(at.x + at.w).toBeLessThanOrEqual(1000);
    expect(at.y).toBeGreaterThanOrEqual(0);
    expect(spotFor({ x: 500, y: 400 }, size, [free], free)).toBeNull();
  });
});
