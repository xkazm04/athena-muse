// Where her face is in the picture of each form: what a small round portrait shows of her. The middle and half
// the width, in points of her picture; tuned by eye, like the places in meeting/stage/places.ts.

import type { AthenaForm } from "../meeting/types";

export const FACE: Record<AthenaForm, readonly [x: number, y: number, half: number]> = {
  flock: [980, 338, 176],
  breath: [490, 690, 440],
  narrator: [566, 640, 500],
  stone: [560, 520, 430],
  sky: [562, 440, 420],
  glass: [450, 660, 400],
  eclipse: [500, 660, 440],
  frost: [430, 560, 400],
  ink: [600, 640, 480],
  battoulah: [590, 500, 400],
  stitches: [560, 520, 400],
  first: [570, 360, 330],
};
