// Where the map brings one, no words stand under a bar, and where all of it is in the window none is cut for that. Pure.

import { boxToScreen, panBy } from "../../canvas/camera";
import type { Box, Camera, Insets, View } from "../../canvas/types";

/** Px on the screen one is brought aside at most, and in what steps a free place is looked for. */
const ASIDE = 280;
const STEP = 8;
/** Px between a word and a bar. */
const AIR = 4;

const over = (a: Box, b: Box): boolean => a.x < b.x + b.w + AIR && b.x < a.x + a.w + AIR && a.y < b.y + b.h + AIR && b.y < a.y + a.h + AIR;

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** Whether that is in the window whole, bars or not. `edges`: what of the window is the page's own. */
export function inWindow(c: Camera, v: View, box: Box, edges: Insets = NONE): boolean {
  const s = boxToScreen(c, v, box);
  return s.x >= edges.left - 1 && s.y >= edges.top - 1 && s.x + s.w <= v.size.w - edges.right + 1 && s.y + s.h <= v.size.h - edges.bottom + 1;
}

/** Every step aside, the shortest first. */
const STEPS = (() => {
  const n = ASIDE / STEP;
  const all: { dx: number; dy: number }[] = [];
  for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) if (x * x + y * y <= n * n) all.push({ dx: x * STEP, dy: y * STEP });
  return all.sort((a, b) => a.dx ** 2 + a.dy ** 2 - (b.dx ** 2 + b.dy ** 2));
})();

/** The camera nearest to `c`, at the same zoom, from which none of `words` stands under one of `bars` (px on the screen);
 *  and, where all of them are whole in the window, none is cut at its edge; where there is none, the one with the fewest of both. `holds`: what has to stay as it is for it. */
export function clearOf(c: Camera, v: View, words: Iterable<Box>, bars: readonly Box[], holds: (c: Camera) => boolean = () => true, edges: Insets = NONE): Camera {
  if (!bars.length) return c;
  const all = [...words].map((b) => boxToScreen(c, v, b));
  const whole = (b: Box, dx: number, dy: number) => b.x + dx >= edges.left && b.y + dy >= edges.top && b.x + b.w + dx <= v.size.w - edges.right && b.y + b.h + dy <= v.size.h - edges.bottom;
  const seen = all.every((b) => whole(b, 0, 0)) ? all : [];
  const near = all.filter((b) => bars.some((bar) => over({ x: b.x - ASIDE, y: b.y - ASIDE, w: b.w + 2 * ASIDE, h: b.h + 2 * ASIDE }, bar)));
  let best = c;
  let fewest = Infinity;
  for (const { dx, dy } of STEPS) {
    let under = 0;
    for (const b of near) if (bars.some((bar) => over({ ...b, x: b.x + dx, y: b.y + dy }, bar)) && ++under >= fewest) break;
    if (under >= fewest) continue;
    for (const b of seen) if (!whole(b, dx, dy) && ++under >= fewest) break;
    if (under >= fewest) continue;
    const to = dx || dy ? panBy(c, v, dx, dy) : c;
    if (!holds(to)) continue;
    [best, fewest] = [to, under];
    if (!under) break;
  }
  return best;
}
