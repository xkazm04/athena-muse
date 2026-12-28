import { describe, expect, it } from "vitest";
import { grow, meet, toScreen } from "./camera";
import { roomy, within, type Label } from "./labels";
import type { View } from "./types";

const view: View = { size: { w: 1000, h: 700 }, insets: { top: 0, right: 300, bottom: 44, left: 0 } };
const at = { x: 350, y: 328, z: 1 };
const label = (id: string, x: number, y: number, over: Partial<Label> = {}): Label => ({ id, of: { x, y, w: 40, h: 20 }, w: 120, h: 24, rank: 1, ...over });
const boxesOf = (labels: Label[], got: ReturnType<typeof roomy>) => labels.flatMap((l) => {
  const p = got.get(l.id);
  if (!p) return [];
  const s = toScreen(at, view, p);
  return [{ x: s.x - p.w / 2, y: s.y - p.h / 2, w: p.w, h: p.h }];
});

describe("the names that have room", () => {
  it("stand over what they name, and one step aside where that is taken", () => {
    const labels = [label("a", 300, 300, { rank: 5 }), label("b", 310, 305), label("c", 320, 310)];
    const got = roomy(labels, at, view);
    expect(got.get("a")).toEqual({ x: 320, y: 310, w: 120, h: 24 });
    const boxes = boxesOf(labels, got);
    expect(boxes).toHaveLength(3);
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(meet(a, b)).toBe(false);
  });
  it("stay away when there is none near enough, the lightest first", () => {
    const labels = Array.from({ length: 12 }, (_, i) => label(`l${i}`, 300, 300, { rank: 12 - i, away: 0 }));
    const got = roomy(labels, at, view);
    expect(got.size).toBeLessThan(12);
    expect([...got.keys()]).toEqual(labels.slice(0, got.size).map((l) => l.id));
    for (const b of boxesOf(labels, got)) expect(meet(grow(labels[0]!.of, 1), b)).toBe(true);
  });
  it("stand on one line where two have no room", () => {
    const taken = [{ x: 0, y: 240, w: 1000, h: 43 }, { x: 0, y: 317, w: 1000, h: 60 }];
    const l = label("a", 300, 290, { h: 42, w: 90, or: { w: 170, h: 24 }, away: 0 });
    expect(roomy([l], at, view, { taken }).get("a")).toMatchObject({ w: 170, h: 24 });
    expect(roomy([{ ...l, or: undefined }], at, view, { taken }).size).toBe(0);
  });
  it("stand at home where what is not their own reaches into it", () => {
    const l = label("a", 300, 300, { shuns: [{ x: 200, y: 200, w: 300, h: 200 }] });
    expect(roomy([l], at, view).get("a")).not.toMatchObject({ x: 320, y: 310 });
    expect(roomy([{ ...l, home: { x: 280, y: 290, w: 100, h: 60 } }], at, view).get("a")).toMatchObject({ x: 320, y: 310 });
  });
  it("where every place lies over what is not its own, take the shape that stays nearest", () => {
    const taken = [{ x: 0, y: 240, w: 1000, h: 43 }, { x: 0, y: 317, w: 1000, h: 60 }];
    const l = label("a", 300, 290, { h: 42, w: 90, or: { w: 170, h: 24 }, shuns: [{ x: 0, y: 0, w: 1000, h: 700 }] });
    expect(roomy([l], at, view, { taken }).get("a")).toMatchObject({ w: 170, h: 24, y: 300 });
  });
  it("cover nothing that is taken, and lie whole in what is free", () => {
    const taken = [{ x: 280, y: 280, w: 100, h: 60 }];
    const labels = [label("a", 300, 300), label("b", 695, 100), label("c", -30, 690)];
    const boxes = boxesOf(labels, roomy(labels, at, view, { taken }));
    expect(boxes).toHaveLength(3);
    expect(meet(boxes[0]!, taken[0]!)).toBe(false);
    for (const b of boxes) expect(within(b, view)).toEqual(b);
  });
});

describe("a name that is bound to a place", () => {
  const row = { x: 280, y: 290, w: 200, h: 44 };
  it("stands whole inside it and over nothing it has to leave clear, or stays away", () => {
    const l = label("a", 300, 300, { inside: row, clear: [{ x: 300, y: 300, w: 20, h: 20 }], fine: true });
    const [box] = boxesOf([l], roomy([l], at, view));
    expect(box!.x).toBeGreaterThanOrEqual(row.x);
    expect(box!.x + box!.w).toBeLessThanOrEqual(row.x + row.w);
    expect(meet(box!, l.clear![0]!)).toBe(false);
    const none = label("a", 300, 300, { inside: { ...row, w: 100 } });
    expect(roomy([none], at, view).size).toBe(0);
  });
});
