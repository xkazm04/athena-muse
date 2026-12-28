// What was changed where one does not look: at which edge its mark stands. Pure.

import { boxToScreen, meet, mid, middle } from "../../canvas/camera";
import type { Box, Camera, Spot, View } from "../../canvas/types";
import type { Side } from "./steps";

export interface Mark {
  side: Side;
  /** The point of the edge it stands at, on the screen. */
  at: Spot;
  /** Those it stands for, the nearest first. */
  ids: readonly string[];
}

/** Px between a mark and the edge, and what the corner's buttons and a mark's own width keep free along it. */
const OFF = 12;
const CORNER = 72;
const HALF = 150;
const BUTTONS = 460;

/** One mark for each edge that something lies behind, however much it is. */
export function marksAt(boxes: Iterable<readonly [string, Box]>, c: Camera, v: View): Mark[] {
  const free: Box = { x: v.insets.left, y: v.insets.top, w: v.size.w - v.insets.left - v.insets.right, h: v.size.h - v.insets.top - v.insets.bottom };
  const m = middle(v);
  const by = new Map<Side, { id: string; far: number; at: Spot }[]>();
  for (const [id, b] of boxes) {
    const s = boxToScreen(c, v, b);
    if (meet(s, free)) continue;
    const p = mid(s);
    const [nx, ny] = [((p.x - m.x) * 2) / free.w, ((p.y - m.y) * 2) / free.h];
    const far = Math.max(Math.abs(nx), Math.abs(ny));
    const side: Side = Math.abs(nx) >= Math.abs(ny) ? (nx < 0 ? "left" : "right") : ny < 0 ? "up" : "down";
    // where the way from the middle to it leaves the screen
    const at = { x: m.x + (p.x - m.x) / far, y: m.y + (p.y - m.y) / far };
    by.set(side, [...(by.get(side) ?? []), { id, far, at }]);
  }
  return [...by].map(([side, all]) => {
    all.sort((a, b) => a.far - b.far);
    const { at } = all[0]!;
    const [r, b] = [free.x + free.w, free.y + free.h];
    const clamp = (x: number, least: number, most: number) => Math.max(least, Math.min(most, x));
    const x = side === "left" ? free.x + OFF : side === "right" ? r - OFF : clamp(at.x, free.x + (side === "down" && !v.flip ? BUTTONS : HALF), Math.max(free.x + HALF, r - (side === "down" && v.flip ? BUTTONS : HALF)));
    const y = side === "up" ? free.y + OFF : side === "down" ? b - OFF : clamp(at.y, free.y + CORNER, b - CORNER);
    return { side, at: { x, y }, ids: all.map((o) => o.id) };
  });
}
