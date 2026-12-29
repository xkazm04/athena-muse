// Where the map brings one, no words stand under a bar, and where all of it is in the window none is cut for that. Pure.

import { boxToScreen, panBy } from "../../canvas/camera";
import type { Box, Camera, Insets, View } from "../../canvas/types";

/** Px on the screen one is brought aside at most, and in what steps a free place is looked for. */
const ASIDE = 280;
const STEP = 8;
/** Px between a word and a bar. */
const AIR = 4;

const over = (a: Box, b: Box): boolean => a.x < b.x + b.w + AIR && b.x < a.x + a.w + AIR && a.y < b.y + b.h + AIR && b.y < a.y + a.h + AIR;

/** Px of the map's own height under which its small map gives way to words, and is no bar to bring them out from under. */
const LOW = 640;
export const isLow = (v: View): boolean => v.size.h - v.insets.top - v.insets.bottom < LOW;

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

/** How many of `words` stand under one of `bars` from there. */
export const barred = (c: Camera, v: View, words: readonly Box[], bars: readonly Box[]): number => words.filter((b) => bars.some((bar) => over(boxToScreen(c, v, b), bar))).length;

/** The same window with the bars at its top as its edge: nothing is placed under them, however many lines they have. */
export function below(v: View, bars: readonly Box[], least: number): View {
  const under = bars.filter((b) => b.y < v.size.h / 2).reduce((y, b) => Math.max(y, b.y + b.h + AIR), v.insets.top);
  return { ...v, insets: { ...v.insets, top: Math.max(v.insets.top, Math.min(under, v.size.h - v.insets.bottom - least)) } };
}
/** What was reckoned for one of two windows with other edges, for the other. */
export const seenFrom = (c: Camera, from: View, to: View): Camera => {
  const [a, b] = [boxToScreen(c, from, ONE), boxToScreen(c, to, ONE)];
  return panBy(c, to, a.x - b.x, a.y - b.y);
};
const ONE: Box = { x: 0, y: 0, w: 1, h: 1 };

/** The camera nearest to `c`, at the same zoom, from which none of `words` stands under one of `bars` (px on the screen);
 *  and, where all of them are whole in the window, none is cut at its edge; where there is none, the one with the fewest of both. `holds`: what has to stay as it is for it; `most`: px it may go aside. */
export function clearOf(c: Camera, v: View, words: Iterable<Box>, bars: readonly Box[], holds: (c: Camera) => boolean = () => true, edges: Insets = NONE, most = ASIDE): Camera {
  if (!bars.length) return c;
  const all = [...words].map((b) => boxToScreen(c, v, b));
  const whole = (b: Box, dx: number, dy: number) => b.x + dx >= edges.left && b.y + dy >= edges.top && b.x + b.w + dx <= v.size.w - edges.right && b.y + b.h + dy <= v.size.h - edges.bottom;
  const seen = all.every((b) => whole(b, 0, 0)) ? all : [];
  const near = all.filter((b) => bars.some((bar) => over({ x: b.x - ASIDE, y: b.y - ASIDE, w: b.w + 2 * ASIDE, h: b.h + 2 * ASIDE }, bar)));
  let best = c;
  let fewest = Infinity;
  for (const { dx, dy } of STEPS) {
    if (Math.hypot(dx, dy) > most) break;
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

/** Px between the edge of the window and what is seen whole. */
const RIM = 10;
/** The largest view, up to `most`, in which all of `box` is in the window and none of its words stands under a bar; null
 *  where that is no larger than `least`. The rows over and under the map leave most of their height free. */
export function wholeOf(box: Box, v: View, wordsAt: (z: number) => Box[], bars: readonly Box[], edges: Insets, least: number, most = 1): Camera | null {
  const [w, h] = [v.size.w - edges.left - edges.right - 2 * RIM, v.size.h - edges.top - edges.bottom - 2 * RIM];
  const mid = { x: edges.left + RIM + w / 2, y: edges.top + RIM + h / 2 };
  for (let z = Math.min(most, w / Math.max(1, box.w), h / Math.max(1, box.h)); z > least + 0.004; z -= 0.01) {
    const words = wordsAt(z);
    const at: Camera = { x: box.x + box.w / 2, y: box.y + box.h / 2, z };
    const s = boxToScreen(at, v, box);
    const c = panBy(at, v, mid.x - s.x - s.w / 2, mid.y - s.y - s.h / 2);
    const to = clearOf(c, v, words, bars, (x) => inWindow(x, v, box, edges));
    if (inWindow(to, v, box, edges) && words.map((b) => boxToScreen(to, v, b)).every((b) => !bars.some((bar) => over(b, bar)) && b.y >= edges.top && b.x >= edges.left && b.x + b.w <= v.size.w - edges.right)) return to;
  }
  return null;
}

/** Px between a mark and its name, and how far off the name may stand at most. */
const BESIDE = 9;
const REACH = 90;
/** Where a name of that size finds room by a mark at `p`: beside it if it can, else over or under it; null where nothing is free. */
export function spotFor(p: { x: number; y: number }, { w, h }: { w: number; h: number }, taken: readonly Box[], free: Box): Box | null {
  let best: Box | null = null;
  let far = Infinity;
  for (const x of [p.x + BESIDE, p.x - BESIDE - w, p.x - w / 2])
    for (let y = p.y - h / 2 - REACH; y <= p.y - h / 2 + REACH; y += 6) {
      const at = { x, y, w, h };
      const off = Math.abs(y + h / 2 - p.y) + (x === p.x - w / 2 ? 12 : x < p.x ? 1 : 0);
      if (off >= far || x < free.x || y < free.y || x + w > free.x + free.w || y + h > free.y + free.h || taken.some((b) => over(at, b))) continue;
      [best, far] = [at, off];
    }
  return best;
}
