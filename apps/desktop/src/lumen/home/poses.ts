// Where she stands at home, and where the line lies (ADR 0117). The three homes are one place seen from three
// distances, so going from one to another is only a way of the camera. The page takes every height from here, and so
// does she; nothing on the page waits for her. Arithmetic only.

import { OVAL } from "../meeting/stage/camera";
import type { Stand } from "../her/scene";
import type { Living } from "./kind";

export interface Pose extends Stand {
  /** Px of the window: the line, and the oval around her. */
  ly: number;
  oval: { x: number; y: number; rx: number; ry: number };
}

/** The bar and the dock, as the frame lays them out (theme/tokens.css). */
export const frameOf = (h: number) => (h <= 820 ? { bar: 58, dock: 110 } : { bar: 66, dock: 118 });

/** The height of the line as a share of the window's. */
const LINE: Record<Living, number> = { near: 0.62, day: 0.64, far: 0.335 };
/** A form that stands on the line is this many times as high as the oval's half, when it is as large as in the meeting. */
const TALL = 2.355;
/** Her world is at least so much wider than high (stage/camera.ts). */
const WIDTH = 1.12;
/** Between the bar and the oval: the numbers of the hours; between the oval and the line: what she says. As many px as the
 *  words take, and in a large window as much as she grew, or her hair would run through them. */
const HOURS = { px: 25, of: 0.13 };
const SAYS = { px: 70, of: TALL - 2 };
/** From afar her hair may come so close to the bar, below the words in it. */
const TOP = 8;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The same whichever way the page is read: her hair flies to the left, so what she shows stands to the right of her. */
export function poseFor(kind: Living, w: number, h: number): Pose {
  const { bar } = frameOf(h);
  const ly = Math.round(h * LINE[kind]) + 0.5;
  const oval = ovalFor(kind, w, bar, ly);
  const unit = oval.ry / OVAL.ry;
  const share = LINE[kind];
  const near = clamp((TALL * oval.ry) / ly, 0.4, 1.6);
  return {
    line: share,
    ly,
    oval,
    her: {
      eyeX: oval.x / w,
      eyeY: oval.y / h,
      zoom: Math.min(h, w / WIDTH) / unit,
      near,
      // the ring says how much of what waited is settled, so it is there once something is (Near.tsx)
      ringA: 0,
      ringR: 1,
      rel: 0,
      ...CUT[kind](share),
      field: 1,
      below: 0.35,
      turn: kind === "near" ? 0.2 : 0,
    },
  };
}

/** Where she fades out above the line: from `cutB` on, and gone at `cutA`. */
const CUT: Record<Living, (line: number) => { cutA: number; cutB: number }> = {
  near: (l) => ({ cutA: l - 0.02, cutB: l - 0.15 }),
  day: (l) => ({ cutA: l - 0.08, cutB: l - 0.2 }),
  far: (l) => ({ cutA: l - 0.004, cutB: l - 0.075 }),
};

function ovalFor(kind: Living, w: number, bar: number, ly: number): Pose["oval"] {
  const of = (x: number, y: number, ry: number) => ({ x, y, ry, rx: (ry * OVAL.rx) / OVAL.ry });
  if (kind === "near") {
    const ry = Math.min(ly * 0.455, w * 0.185);
    return of(w * 0.27, ly - ry * 1.13, ry);
  }
  if (kind === "day") {
    const high = ly - bar;
    const ry = Math.min((high - HOURS.px - SAYS.px) / 2, high / (2 + HOURS.of + SAYS.of), w * 0.17);
    return of(w / 2, ly - Math.max(SAYS.px, SAYS.of * ry) - ry, ry);
  }
  const ry = Math.min((ly - bar + TOP) / TALL, w * 0.1);
  return of(w / 2, ly - ry * 1.12, ry);
}

/** The place for the picture that rises out of the lines beside her: its middle and its height, as shares. */
export function reliefFor(w: number, h: number): { rx: number; ry: number; rh: number } {
  const { bar } = frameOf(h);
  const ly = h * LINE.near;
  const top = bar + 6;
  // the thing's own words stand on the line under it
  const room = ly - 138 - top;
  return { rx: 0.7, ry: (top + room / 2) / h, rh: Math.min(room, (w * 0.5) / 1.65) / h };
}
