// Where the person stood before they were taken elsewhere, so that one "Back" returns there: the same place at the same size
// with the same card. Pure.

import type { Camera, Spot } from "../../canvas/types";
import type { ListOf } from "../views/names";
import type { Laid } from "./arrange";
import type { Folds } from "./folds";

/** So many steps back are kept. */
export const STEPS_BACK = 20;
export interface Stand<Open> {
  camera: Camera;
  /** What stood nearest to the middle of the window, and where: branches may have grown since. */
  by: { id: string; at: Spot } | null;
  /** What was read, and what had the keyboard. */
  open: Open | null;
  focus: string | null;
  /** How much was unfolded, by the person and by the way that led somewhere. */
  kept: Folds;
  led: ReadonlySet<string>;
  /** The person folded or unfolded something since: that stays when they go back. */
  own?: boolean;
  /** Going on from place to place is one journey: Back leads to where it began. */
  journey?: string;
  /** They came out of a list, which lay over the map: it opens again. */
  list?: ListOf;
}

export function standAt(camera: Camera, laid: Laid): Stand<never>["by"] {
  let best: { id: string; at: Spot; far: number } | null = null;
  for (const [id, p] of laid.at) {
    const far = Math.hypot(p.x + p.w / 2 - camera.x, p.y + p.th / 2 - camera.y);
    if (!best || far < best.far) best = { id, at: { x: p.x, y: p.y }, far };
  }
  return best && { id: best.id, at: best.at };
}
/** The same view of what is there now. */
export function viewAgain({ camera, by }: Pick<Stand<unknown>, "camera" | "by">, laid: Laid): Camera {
  const now = by && laid.at.get(by.id);
  return now ? { ...camera, x: camera.x + now.x - by.at.x, y: camera.y + now.y - by.at.y } : camera;
}
const near = (a: Camera, b: Camera) => Math.abs(a.x - b.x) * a.z < 2 && Math.abs(a.y - b.y) * a.z < 2 && Math.abs(a.z / b.z - 1) < 0.01;
/** A step to where one stands already is none, nor is one more of the same journey. */
export function pushed<Open>(trail: readonly Stand<Open>[], to: Stand<Open>, same: (a: Open | null, b: Open | null) => boolean): readonly Stand<Open>[] {
  if (to.journey && trail.some((s) => s.journey === to.journey)) return trail;
  const top = trail[trail.length - 1];
  if (top && !to.list && !top.list && near(top.camera, to.camera) && same(top.open, to.open)) return to.journey ? [...trail.slice(0, -1), { ...top, journey: to.journey }] : trail;
  return [...trail, to].slice(-STEPS_BACK);
}
