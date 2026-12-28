// Where she stands on the pages of Settings, and where the line lies under her: the arithmetic of Home (home/poses.ts)
// for a place that is not in the middle.

import type { Stand } from "../../her/scene";
import { frameOf, poseFor } from "../../home/poses";
import { OVAL } from "../../meeting/stage/camera";

/** Px of the window: the line she stands on. */
export interface Place {
  ly: number;
  stand: Stand;
}

/** As in home/poses.ts: how high she is against her oval, and how much wider than high her world is at least. */
const TALL = 2.355;
const WIDTH = 1.12;
const TOP = 8;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** She, small, on a line at `line` of the height, `x` of the width away from the left. */
export function standSmall(w: number, h: number, line: number, x: number): Place {
  const { bar } = frameOf(h);
  const ly = Math.round(h * line) + 0.5;
  const ry = Math.min((ly - bar + TOP) / TALL, w * 0.1);
  const far = poseFor("far", w, h).her;
  return {
    ly,
    stand: {
      line,
      her: {
        ...far,
        eyeX: x,
        eyeY: (ly - ry * 1.12) / h,
        zoom: Math.min(h, w / WIDTH) / (ry / OVAL.ry),
        near: clamp((TALL * ry) / ly, 0.4, 1.6),
        cutA: line - 0.004,
        cutB: line - 0.075,
      },
    },
  };
}

/** She, large, to the left of what is said: as at Home before one thing, on a line further down. */
export function standLarge(w: number, h: number, line: number): Place {
  const ly = Math.round(h * line) + 0.5;
  const ry = Math.min(ly * 0.36, w * 0.165);
  return {
    ly,
    stand: {
      line,
      her: {
        ...poseFor("near", w, h).her,
        eyeX: 0.245,
        eyeY: (ly - ry * 1.13) / h,
        zoom: Math.min(h, w / WIDTH) / (ry / OVAL.ry),
        near: clamp((TALL * ry) / ly, 0.4, 1.6),
        cutA: line - 0.02,
        cutB: line - 0.15,
      },
    },
  };
}
