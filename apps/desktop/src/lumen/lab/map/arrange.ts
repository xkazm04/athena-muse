// What every look arranges with: a tree with the real sizes of its cards, and islands around a middle. Pure; the same
// input gives the same picture. Nothing here lets a picture settle by itself: with a layout that does, one more card
// moved the others by a median of 2,676 px (.spark canvas research, 28 December 2026).

import { around, meet } from "../../canvas/camera";
import type { Box, Size, Spot } from "../../canvas/types";

/** Boxes in a room of their own; it begins at 0, 0. */
export interface Block extends Size {
  boxes: ReadonlyMap<string, Box>;
}

const shifted = (boxes: Iterable<[string, Box]>, dx: number, dy: number): [string, Box][] => [...boxes].map(([id, b]) => [id, { ...b, x: b.x + dx, y: b.y + dy }]);

export function blockOf(boxes: Iterable<[string, Box]>): Block {
  const all = [...boxes];
  const a = around(all.map(([, b]) => b));
  return { boxes: new Map(shifted(all, -a.x, -a.y)), w: a.w, h: a.h };
}

export interface TreeStyle {
  /** To which side what hangs under a thing stands. */
  to: "right" | "left" | "down";
  /** Px between two that stand side by side under one, and between one and what hangs under it. */
  gap: number;
  level: number;
}

/** A thing with all that hangs under it, each branch as near to the one before it as the real sizes allow. */
export function treeOf(id: string, hangs: ReadonlyMap<string, readonly string[]>, sizeOf: (id: string) => Size, style: TreeStyle): Block {
  const down = style.to === "down";
  // built to the right or down, turned over at the end
  const grow = (at: string): [string, Box][] => {
    const own = sizeOf(at);
    const placed: [string, Box][] = [];
    const heads: Box[] = [];
    for (const child of hangs.get(at) ?? []) {
      const branch = down ? shifted(grow(child), 0, own.h + style.level) : shifted(grow(child), own.w + style.level, 0);
      let by = 0;
      for (const [, b] of branch)
        for (const [, p] of placed) {
          if (down ? b.y < p.y + p.h + style.gap && p.y < b.y + b.h + style.gap : b.x < p.x + p.w + style.gap && p.x < b.x + b.w + style.gap) by = Math.max(by, down ? p.x + p.w + style.gap - b.x : p.y + p.h + style.gap - b.y);
        }
      const there = down ? shifted(branch, by, 0) : shifted(branch, 0, by);
      placed.push(...there);
      heads.push(there[0]![1]);
    }
    const [first, last] = [heads[0], heads[heads.length - 1]];
    const mid = first && last ? (down ? (first.x + last.x + last.w) / 2 - own.w / 2 : (first.y + last.y + last.h) / 2 - own.h / 2) : 0;
    return [[at, { ...own, x: down ? mid : 0, y: down ? 0 : mid }], ...placed];
  };
  const built = grow(id);
  return blockOf(style.to === "left" ? built.map(([k, b]) => [k, { ...b, x: -b.x - b.w }]) : built);
}

export interface PackStyle {
  /** Px between two islands. */
  gap: number;
  /** How wide the whole should be for its height. */
  aspect: number;
}

/** Places islands around the middle one, each as near to it as there is room, in the order they come. The first island
 *  stands at its place: give the middle first. Returns the top left corner of each. */
export function islandsOf(sizes: readonly Size[], { gap, aspect }: PackStyle): Spot[] {
  const placed: Box[] = [];
  const middle = { x: (sizes[0]?.w ?? 0) / 2, y: (sizes[0]?.h ?? 0) / 2 };
  for (const s of sizes) {
    if (!placed.length) {
      placed.push({ x: 0, y: 0, ...s });
      continue;
    }
    let best: Box | null = null;
    let least = Infinity;
    const whole = around(placed);
    for (const p of placed) {
      // beside, over and under each that stands, with its edges or its middle in line with it
      const xs = [p.x, p.x + p.w / 2 - s.w / 2, p.x + p.w - s.w, p.x + p.w + gap, p.x - s.w - gap];
      const ys = [p.y, p.y + p.h / 2 - s.h / 2, p.y + p.h - s.h, p.y + p.h + gap, p.y - s.h - gap];
      for (const [i, x] of xs.entries())
        for (const [j, y] of ys.entries()) {
          if (i < 3 && j < 3) continue;
          const at = { x, y, ...s };
          if (placed.some((o) => meet(o, at, gap - 0.5))) continue;
          const [dx, dy] = [x + s.w / 2 - middle.x, y + s.h / 2 - middle.y];
          const grown = around([whole, at]);
          // near the middle, and the whole keeps its shape
          const cost = Math.hypot(dx / aspect, dy) + 0.35 * Math.max(grown.w / aspect, grown.h);
          if (cost < least - 0.5) [least, best] = [cost, at];
        }
    }
    placed.push(best ?? { x: whole.x + whole.w + gap, y: whole.y, ...s });
  }
  return placed.map(({ x, y }) => ({ x, y }));
}
