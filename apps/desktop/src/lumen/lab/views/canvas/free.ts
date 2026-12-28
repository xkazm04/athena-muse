// Free ground: where something new can stand without lying on a card, a name or a line, as near as there is room to what
// it belongs to. The ground is read once into cells, so a place is found in a few milliseconds on a design of any size.
// Pure: the same ground gives the same place.

import { around, grow } from "../../../canvas/camera";
import type { Box, Size, Spot } from "../../../canvas/types";

/** Px of the world one cell is wide, and what is kept free around what stands there. */
const CELL = 20;
export const AIR = 28;

export interface Ground {
  x: number;
  y: number;
  cols: number;
  rows: number;
  /** Whether each cell is taken, and how many are up to each corner: any rectangle is counted with four reads. */
  taken: Uint8Array;
  sum: Int32Array;
}

const cells = (g: Pick<Ground, "x" | "y">, b: Box) => ({ l: Math.floor((b.x - g.x) / CELL), t: Math.floor((b.y - g.y) / CELL), r: Math.ceil((b.x + b.w - g.x) / CELL), b: Math.ceil((b.y + b.h - g.y) / CELL) });

function counted(g: Ground): Ground {
  const w = g.cols + 1;
  for (let y = 0; y < g.rows; y++) {
    let row = 0;
    for (let x = 0; x < g.cols; x++) {
      row += g.taken[y * g.cols + x]!;
      g.sum[(y + 1) * w + x + 1] = g.sum[y * w + x + 1]! + row;
    }
  }
  return g;
}

/** What stands on the ground: boxes, and lines as rows of places. */
export function groundOf(boxes: readonly Box[], lines: readonly (readonly Spot[])[] = []): Ground {
  const all = grow(around([...boxes, ...lines.flat().map((p) => ({ ...p, w: 0, h: 0 }))]), CELL);
  const [cols, rows] = [Math.ceil(all.w / CELL) + 1, Math.ceil(all.h / CELL) + 1];
  const g: Ground = { x: all.x, y: all.y, cols, rows, taken: new Uint8Array(cols * rows), sum: new Int32Array((cols + 1) * (rows + 1)) };
  for (const b of boxes) {
    const c = cells(g, b);
    for (let y = Math.max(0, c.t); y < Math.min(rows, c.b); y++) g.taken.fill(1, y * cols + Math.max(0, c.l), y * cols + Math.min(cols, Math.max(0, c.r)));
  }
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (CELL / 2)));
      for (let k = 0; k <= steps; k++) {
        const [x, y] = [Math.floor((a.x + ((b.x - a.x) * k) / steps - g.x) / CELL), Math.floor((a.y + ((b.y - a.y) * k) / steps - g.y) / CELL)];
        g.taken[y * cols + x] = 1;
      }
    }
  return counted(g);
}

/** Whether nothing stands where `b` would. */
export function isFree(g: Ground, b: Box): boolean {
  const c = cells(g, b);
  const [l, t, r, bottom] = [Math.max(0, c.l), Math.max(0, c.t), Math.min(g.cols, c.r), Math.min(g.rows, c.b)];
  if (l >= r || t >= bottom) return true;
  const w = g.cols + 1;
  return g.sum[bottom * w + r]! - g.sum[t * w + r]! - g.sum[bottom * w + l]! + g.sum[t * w + l]! === 0;
}

/** The nearest place to `near` where something of this size stands alone, `air` px from everything. Beyond all that
 *  stands the ground is empty, so there is always one. `within`: where it has to stand; null when it has no room there. */
export function free(at: Ground, near: Box, size: Size, more?: { air?: number; within?: undefined }): Box;
export function free(at: Ground, near: Box, size: Size, more: { air?: number; within?: Box }): Box | null;
export function free(at: Ground, near: Box, size: Size, { air = AIR, within }: { air?: number; within?: Box } = {}): Box | null {
  const whole = { x: at.x - size.w - 2 * air, y: at.y - size.h - 2 * air, w: at.cols * CELL + size.w + 4 * air, h: at.rows * CELL + size.h + 4 * air };
  const [nx, ny] = [near.x + near.w / 2, near.y + near.h / 2];
  let best: Box | null = null;
  let least = Infinity;
  const from = (o: number, least_: number) => o + Math.ceil((least_ - o) / CELL) * CELL;
  const [x0, x1] = within ? [within.x, within.x + within.w - size.w] : [Math.min(whole.x, near.x - size.w - air), Math.max(whole.x + whole.w, near.x + near.w + air)];
  const [y0, y1] = within ? [within.y, within.y + within.h - size.h] : [Math.min(whole.y, near.y - size.h - air), Math.max(whole.y + whole.h, near.y + near.h + air)];
  for (let y = from(at.y, y0); y <= y1; y += CELL) {
    const dy = Math.max(0, near.y - y - size.h, y - near.y - near.h);
    if (dy >= least) continue;
    for (let x = from(at.x, x0); x <= x1; x += CELL) {
      const dx = Math.max(0, near.x - x - size.w, x - near.x - near.w);
      // how far it is from it, and among equals the one that stands straight beside or under it
      const far = Math.hypot(dx, dy) + 0.12 * Math.hypot(x + size.w / 2 - nx, y + size.h / 2 - ny);
      if (far >= least) continue;
      const box = { x, y, w: size.w, h: size.h };
      if (!isFree(at, grow(box, air))) continue;
      [best, least] = [box, far];
    }
  }
  return best;
}

/** The same, in `front` when there is room in it, else wherever there is. */
export const freeFirst = (at: Ground, near: Box, size: Size, front: Box | undefined, air = AIR): Box => (front && free(at, near, size, { air, within: front })) ?? free(at, near, size, { air });
