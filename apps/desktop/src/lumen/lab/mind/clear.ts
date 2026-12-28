// Where the map brings one, no words stand under a bar. Pure.

import { boxToScreen, panBy } from "../../canvas/camera";
import type { Box, Camera, View } from "../../canvas/types";

/** Px on the screen one is brought aside at most, and in what steps a free place is looked for. */
const ASIDE = 150;
const STEP = 6;
/** Px between a word and a bar. */
const AIR = 4;

const over = (a: Box, b: Box): boolean => a.x < b.x + b.w + AIR && b.x < a.x + a.w + AIR && a.y < b.y + b.h + AIR && b.y < a.y + a.h + AIR;

/** Every step aside, the shortest first. */
const STEPS = (() => {
  const n = ASIDE / STEP;
  const all: { dx: number; dy: number }[] = [];
  for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) if (x * x + y * y <= n * n) all.push({ dx: x * STEP, dy: y * STEP });
  return all.sort((a, b) => a.dx ** 2 + a.dy ** 2 - (b.dx ** 2 + b.dy ** 2));
})();

/** The camera nearest to `c`, at the same zoom, from which none of `words` stands under one of `bars` (px on the screen);
 *  where there is none, the one with the fewest. `holds`: what has to stay as it is for it. */
export function clearOf(c: Camera, v: View, words: Iterable<Box>, bars: readonly Box[], holds: (c: Camera) => boolean = () => true): Camera {
  if (!bars.length) return c;
  const near = [...words].map((b) => boxToScreen(c, v, b)).filter((b) => bars.some((bar) => over({ x: b.x - ASIDE, y: b.y - ASIDE, w: b.w + 2 * ASIDE, h: b.h + 2 * ASIDE }, bar)));
  let best = c;
  let fewest = Infinity;
  for (const { dx, dy } of STEPS) {
    let under = 0;
    for (const b of near) if (bars.some((bar) => over({ ...b, x: b.x + dx, y: b.y + dy }, bar)) && ++under >= fewest) break;
    if (under >= fewest) continue;
    const to = dx || dy ? panBy(c, v, dx, dy) : c;
    if (!holds(to)) continue;
    [best, fewest] = [to, under];
    if (!under) break;
  }
  return best;
}
