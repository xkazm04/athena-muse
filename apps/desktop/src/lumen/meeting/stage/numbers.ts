// The numbers the stage eases to (ADR 0113), where each begins and how fast it goes when nobody asks for
// another speed. All of them were tuned by eye on the prototype; a change here changes how she moves.

import type { StageKey } from "../types";

export const NUMBERS: Record<StageKey, readonly [start: number, speed: number]> = {
  eyeX: [0.5, 3.2],
  eyeY: [0.5, 3.2],
  zoom: [53, 3],
  cutA: [0.655, 3.2],
  cutB: [0.54, 3.2],
  lineY: [0.66, 4],

  show: [0, 2.4],
  stir: [0, 3],
  lid: [1, 5],
  smile: [0.1, 4],
  brow: [0, 5],
  turn: [0, 2.6],
  tilt: [0, 2.6],
  hx: [0, 2.6],
  near: [1, 3],
  think: [0, 6],

  ringA: [0, 3],
  ringR: [1, 3],
  ringW: [2, 4],
  crest: [0, 2.5],
  prog: [0, 2.6],

  fan: [0, 2.2],
  field: [0, 3],
  below: [0.35, 3],

  rel: [0, 1.3],
  sun: [0, 1.6],
  made: [1, 1.1],
  rx: [0.5, 2.4],
  ry: [0.4, 2.4],
  rh: [0.5, 2.4],

  veil: [0, 6],
};

/** What moves something across the window. The rest only changes how much of a thing is there, and may take its
 *  time even for somebody who asked for less movement. */
const MOVES: readonly StageKey[] = [
  "eyeX",
  "eyeY",
  "zoom",
  "cutA",
  "cutB",
  "lineY",
  "turn",
  "tilt",
  "hx",
  "near",
  "ringR",
  "ringW",
  "fan",
  "rel",
  "rx",
  "ry",
  "rh",
];

export const isMove = (k: StageKey): boolean => MOVES.includes(k);
