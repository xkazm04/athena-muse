// The projects as a landscape (ADR 0117): a relief the lines of the ground rise into, like the pictures beside her
// (emblems.ts). For every point of the picture the hillside that is seen there is worked out once, column by column
// from the front to the back (ridge.ts knows the hills); the ground then draws its own lines over it, in its own light.

import type { Sheet } from "../meeting/types";
import { type Chain, cutOf, type Field } from "./ridge";

/** Points from top to bottom; from left to right as many as the shape needs. */
const ROWS = 400;
/** The ground lifts a line by this share of half the picture (stage/shaders.ts). */
const PUSH = 0.62;
/** A picture fades towards its edges from this share on: the field ends before that, at today with a clean cut. */
const WHOLE = 0.84;

/** The picture's place: its middle and its height as shares of the window. */
export function landAt(field: Field, w: number, h: number): { rx: number; ry: number; rh: number } {
  return { rx: (field.left + field.right) / 2 / w, ry: (field.top + field.bottom) / 2 / h, rh: (field.bottom - field.top) / WHOLE / h };
}

/** `chains` from the back to the front. `key`: what it is made of, so the same landscape is worked out once. `mirror`:
 *  its days run from the right to the left. */
export function landSheet(chains: readonly Chain[], field: Field, key: string, mirror = false): Sheet {
  const [width, height] = [(field.right - field.left) / WHOLE, (field.bottom - field.top) / WHOLE];
  const [left, top] = [(field.left + field.right - width) / 2, (field.top + field.bottom - height) / 2];
  const columns = Math.round((ROWS * width) / height);
  const px = height / ROWS;
  return {
    key: `land ${key}`,
    columns,
    rows: ROWS,
    before: true,
    draw() {
      const seen = new Float32Array(columns * ROWS);
      const near = new Float32Array(columns * ROWS);
      const ground = new Float32Array(ROWS + 1);
      for (let c = 0; c < columns; c++) {
        const share = (left + (c + 0.5) * px - field.left) / (field.right - field.left);
        if (share < 0 || share > 1) continue;
        ground.fill(0);
        for (const chain of chains) {
          const cut = cutOf(chain, (mirror ? 1 - share : share) * (chain.high.length - 1), c * px);
          if (!cut) continue;
          const last = Math.min(ROWS, Math.ceil((cut.to - top) / px));
          for (let j = Math.max(0, Math.floor((cut.from - top) / px)); j <= last; j++) ground[j]! += cut.high(top + j * px);
        }
        // what stands higher on the page than everything before it is seen
        let sky = height;
        let [y0, z0, h0] = [height, height, 0];
        for (let j = ROWS; j >= 0; j--) {
          const z = j * px;
          const h = ground[j]!;
          const y = z - h;
          if (y < sky) {
            for (let r = Math.min(ROWS - 1, Math.floor(sky / px)); r >= 0 && r * px >= y; r--) {
              const k = y0 - y > 1e-3 ? Math.max(0, Math.min(1, (y0 - r * px) / (y0 - y))) : 1;
              seen[(ROWS - 1 - r) * columns + c] = h0 + (h - h0) * k;
              near[(ROWS - 1 - r) * columns + c] = (z0 + (z - z0) * k) / height;
            }
            sky = y;
          }
          [y0, z0, h0] = [y, z, h];
        }
      }
      const push = (PUSH * height) / 2;
      return (_x, _y, out, column, row) => {
        const at = row * columns + column;
        const h = seen[at]!;
        if (!h) return;
        const depth = near[at]!;
        out[0] = h / push;
        // the plain is the ground itself; a hill comes out of it as it rises, and those in front are nearer to the light
        const there = Math.min(1, h / 8);
        out[1] = there * there * (3 - 2 * there) * (0.66 + 0.34 * depth);
        out[2] = 0.36 + 0.86 * Math.min(1.3, h / 36) * (0.62 + 0.38 * depth);
      };
    },
  };
}
