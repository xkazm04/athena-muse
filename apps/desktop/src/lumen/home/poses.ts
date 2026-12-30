// Where she stands, and where the line lies (ADR 0117): near, as at home, or small on the horizon, as on the pages beside
// it. They are one place seen from two distances, so going from one to the other is only a way of the camera. The page
// takes every height from here, and so does she; nothing on the page waits for her. Arithmetic only.

import { OVAL } from "../meeting/stage/camera";
import type { Stand } from "../her/scene";

/** How far away she is. */
type From = "near" | "far";

export interface Pose extends Stand {
  /** Px of the window: the line, and the oval around her. */
  ly: number;
  oval: { x: number; y: number; rx: number; ry: number };
}

/** The bar and the dock, as the frame lays them out (theme/tokens.css). */
export const frameOf = (h: number) => (h <= 820 ? { bar: 58, dock: 110 } : { bar: 66, dock: 118 });

/** The height of the line as a share of the window's. */
const LINE: Record<From, number> = { near: 0.62, far: 0.335 };
/** A form that stands on the line is this many times as high as the oval's half, when it is as large as in the meeting. */
const TALL = 2.355;
/** Her world is at least so much wider than high (stage/camera.ts). */
const WIDTH = 1.12;
/** The words stand here, as a share of the width: right of her, whichever way the page is read, because her hair flies to
 *  the left. */
export const WORDS_AT = 0.7;
/** From afar her hair may come so close to the bar, below the words in it. */
const TOP = 8;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The same whichever way the page is read. */
export function poseFor(kind: From, w: number, h: number): Pose {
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
const CUT: Record<From, (line: number) => { cutA: number; cutB: number }> = {
  near: (l) => ({ cutA: l - 0.02, cutB: l - 0.15 }),
  far: (l) => ({ cutA: l - 0.004, cutB: l - 0.075 }),
};

function ovalFor(kind: From, w: number, bar: number, ly: number): Pose["oval"] {
  const of = (x: number, y: number, ry: number) => ({ x, y, ry, rx: (ry * OVAL.rx) / OVAL.ry });
  if (kind === "near") {
    const ry = Math.min(ly * 0.455, w * 0.185);
    return of(w * 0.27, ly - ry * 1.13, ry);
  }
  const ry = Math.min((ly - bar + TOP) / TALL, w * 0.1);
  return of(w / 2, ly - ry * 1.12, ry);
}
