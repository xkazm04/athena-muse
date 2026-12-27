// How her world lies on the window (ADR 0113). Her world has its own unit, about a centimetre of a head as
// large as life, x to the right and y up; her eyes are at the height EYES. Everything that has a place on the
// page and a place on her goes through here: the labels, the twin, the pointer, the picture in the lines. It is
// arithmetic only, so it stands right even where nothing can be drawn.

import type { Point, StageGoals } from "../types";
import { clamp } from "./springs";

/** The height of her eyes, and the middle of the oval around her. */
export const EYES = 3.4;
/** The oval, from its middle to its edge. */
export const OVAL = { rx: 12.6, ry: 14.6 } as const;
/** Her world is at least this much wider than it is high, so a narrow window shows her smaller and whole. */
const WIDTH = 1.12;

export interface View {
  width: number;
  height: number;
  /** Px of the page for one unit of her world. */
  unit: number;
  /** The point of her world in the middle of the window. */
  x: number;
  y: number;
}

export function viewOf(s: Pick<StageGoals, "eyeX" | "eyeY" | "zoom" | "hx">, width: number, height: number): View {
  const unit = unitOf(s.zoom, width, height);
  return { width, height, unit, x: s.hx - ((s.eyeX - 0.5) * width) / unit, y: EYES - ((0.5 - s.eyeY) * height) / unit };
}

export const unitOf = (zoom: number, width: number, height: number): number => Math.min(height, width / WIDTH) / zoom;

export const toPage = (v: View, x: number, y: number): Point => [(x - v.x) * v.unit + v.width / 2, v.height / 2 - (y - v.y) * v.unit];
export const toWorld = (v: View, px: number, py: number): Point => [(px - v.width / 2) / v.unit + v.x, (v.height / 2 - py) / v.unit + v.y];

/** The oval on the page. */
export function ovalOf(v: View, s: Pick<StageGoals, "hx" | "ringR">): { x: number; y: number; rx: number; ry: number } {
  const [x, y] = toPage(v, s.hx, EYES);
  return { x, y, rx: OVAL.rx * s.ringR * v.unit, ry: OVAL.ry * s.ringR * v.unit };
}

/** From one line of the ground to the next, in whole pixels of what is drawn: else they would shimmer. */
export const rowPitch = (height: number, ratio: number): number => Math.round(clamp(4.8 + (height - 720) / 360, 4.6, 7) * ratio);
