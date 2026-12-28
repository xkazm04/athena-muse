// Where the keyboard goes next on a ground without rows: to the nearest thing on that side, or along what is tied. Pure.

import { mid } from "../../canvas/camera";
import type { Box } from "../../canvas/types";
import type { Reach } from "../views/reach";
import type { Scene } from "./scene";

export type Side = "left" | "right" | "up" | "down";
export const SIDES: Readonly<Record<string, Side>> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

/** The side of the world an arrow points to; none for another key. */
export const sideOf = (key: string, flip: boolean): Side | undefined => {
  const side = SIDES[key];
  return flip && side === "left" ? "right" : flip && side === "right" ? "left" : side;
};

/** How much further a px to the side counts than a px ahead. */
const ASIDE = 2.5;

/** The nearest of `stops` on that side of `from`: what lies straight ahead comes before what lies aside. */
export function nearestOn(from: Box, side: Side, stops: Iterable<readonly [string, Box]>, not?: string | null): string | null {
  const wide = side === "left" || side === "right";
  const sign = side === "right" || side === "down" ? 1 : -1;
  const a = mid(from);
  let best: string | null = null;
  let least = Infinity;
  for (const [id, b] of stops) {
    if (id === not) continue;
    const m = mid(b);
    const ahead = sign * (wide ? m.x - a.x : m.y - a.y);
    if (ahead < 1) continue;
    const gap = Math.max(0, sign > 0 ? (wide ? b.x - from.x - from.w : b.y - from.y - from.h) : wide ? from.x - b.x - b.w : from.y - b.y - b.h);
    const aside = wide ? Math.max(0, b.y - from.y - from.h, from.y - b.y - b.h) : Math.max(0, b.x - from.x - from.w, from.x - b.x - b.w);
    // what is more beside it than ahead belongs to the other arrows
    if (aside > 0 && !gap) continue;
    const cost = gap + ASIDE * aside + 0.2 * Math.abs(wide ? m.y - a.y : m.x - a.x) + 0.01 * ahead;
    if (cost < least) [least, best] = [cost, id];
  }
  return best;
}

/** Up: what a decision rests on, the one it hangs under first. Down: what rests on it, the heaviest first. */
export function tiedTo(id: string, side: "up" | "down", scene: Scene, reach: Reach): string[] {
  const t = scene.things.get(id);
  const heavy = (x: string) => scene.things.get(x)?.weight ?? 0;
  return [...new Set((side === "up" ? reach.on : reach.by).get(id) ?? [])].filter((x) => x !== id && scene.things.has(x)).sort((a, b) => Number(b === t?.under) - Number(a === t?.under) || heavy(b) - heavy(a));
}
