import { describe, expect, it } from "vitest";
import { meet } from "../../canvas/camera";
import type { Box } from "../../canvas/types";
import { reachOf } from "../views/reach";
import { blockOf, islandsOf, treeOf } from "./arrange";
import { plain } from "./looks/plain";
import { measureAll } from "./measure";
import { sceneOf } from "./scene";
import { DESIGNS, aTree, between, chance } from "./testing/designs";

const measure = (text: string) => text.length * 0.52;
const touching = (boxes: readonly Box[], gap = 0) => {
  let n = 0;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (meet(boxes[i]!, boxes[j]!, gap - 0.01)) n++;
  return n;
};
const SIDES = ["right", "left", "down"] as const;

describe("a tree", () => {
  it.each(SIDES)("grown to the %s holds each thing once and lets no two touch, whatever its shape", (to) => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = chance(seed);
      const n = 1 + Math.floor(r() * 40);
      const { hangs, sizeOf } = aTree(r, n);
      const block = treeOf("0", hangs, sizeOf, { to, gap: 20, level: 48 });
      expect(block.boxes.size).toBe(n);
      expect(touching([...block.boxes.values()], 20)).toBe(0);
      for (const b of block.boxes.values()) {
        expect(Math.min(b.x, b.y)).toBeGreaterThanOrEqual(-0.01);
        expect(b.x + b.w).toBeLessThanOrEqual(block.w + 0.01);
        expect(b.y + b.h).toBeLessThanOrEqual(block.h + 0.01);
      }
      // what hangs under a thing stands on that side of it
      for (const [at, row] of hangs)
        for (const id of row) {
          const [p, c] = [block.boxes.get(at)!, block.boxes.get(id)!];
          if (to === "right") expect(c.x).toBeCloseTo(p.x + p.w + 48);
          else if (to === "left") expect(c.x + c.w).toBeCloseTo(p.x - 48);
          else expect(c.y).toBeCloseTo(p.y + p.h + 48);
        }
    }
  });
});

describe("islands", () => {
  it("never touch, and the first stands at its place", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = chance(seed);
      const sizes = Array.from({ length: 1 + Math.floor(r() * 14) }, () => ({ w: between(r, 80, 2400), h: between(r, 60, 1800) }));
      const at = islandsOf(sizes, { gap: 90, aspect: 1.6 });
      expect(at[0]).toEqual({ x: 0, y: 0 });
      expect(touching(at.map((p, i) => ({ ...p, ...sizes[i]! })), 89.5)).toBe(0);
    }
  });
  it("of none are none", () => expect(islandsOf([], { gap: 1, aspect: 1 })).toEqual([]));
});

describe.each(Object.entries(DESIGNS))("the design %s", (_name, lab) => {
  const scene = sceneOf(lab, reachOf(lab));
  const sizes = measureAll(scene.things.values(), plain.card, measure);

  it("has trees and islands that do not touch", () => {
    const blocks = scene.areas.map((a) => blockOf((scene.hangs.get(a.id) ?? []).slice(0, 1).flatMap((id) => [...treeOf(id, scene.hangs, (t) => sizes.get(t)!, { to: "right", gap: 20, level: 40 }).boxes])));
    for (const b of blocks) expect(touching([...b.boxes.values()], 20)).toBe(0);
    const at = islandsOf(blocks, { gap: 60, aspect: 1.6 });
    expect(touching(at.map((p, i) => ({ ...p, w: blocks[i]!.w, h: blocks[i]!.h })), 59.5)).toBe(0);
  });

  it("stands in the plain look with every thing of an area once and none over another", () => {
    const at = plain.arrange(scene, sizes);
    expect(new Set(at.boxes.keys())).toEqual(new Set(scene.areas.flatMap((a) => a.things)));
    expect(touching([...at.boxes.values()])).toBe(0);
    expect(touching([at.heart, ...[...at.areas.values()].map((a) => a.box)])).toBe(0);
  });
});
