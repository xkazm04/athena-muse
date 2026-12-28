// The one place where the world is turned into the screen and back (registry: canvas-graph/viewport-transform). Pure.
// Nothing else in the app multiplies or divides by the zoom.

import type { Box, Camera, Distance, Insets, Spot, View } from "./types";

/** How small and how large the world is ever drawn. */
export const LEAST = 0.06;
export const MOST = 2;
/** What the buttons and keys step through. */
export const STOPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2] as const;
/** Below the first one stands far away, from the second on near; `HOLD` keeps a zoom at the border from flickering. */
const FAR = 0.44;
const NEAR = 0.86;
const HOLD = 0.05;

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export const clampZ = (z: number): number => Math.min(MOST, Math.max(LEAST, z));

/** The middle of what no panel covers, on the screen. */
export const middle = ({ size, insets: i }: View): Spot => ({ x: (i.left + size.w - i.right) / 2, y: (i.top + size.h - i.bottom) / 2 });

/** Which way the world's right is on the screen. */
export const way = (v: Pick<View, "flip">): 1 | -1 => (v.flip ? -1 : 1);

export function toScreen(c: Camera, v: View, p: Spot): Spot {
  const m = middle(v);
  return { x: m.x + way(v) * (p.x - c.x) * c.z, y: m.y + (p.y - c.y) * c.z };
}

export function toWorld(c: Camera, v: View, s: Spot): Spot {
  const m = middle(v);
  return { x: c.x + (way(v) * (s.x - m.x)) / c.z, y: c.y + (s.y - m.y) / c.z };
}

export function boxToScreen(c: Camera, v: View, b: Box): Box {
  const at = toScreen(c, v, v.flip ? { x: b.x + b.w, y: b.y } : b);
  return { ...at, w: b.w * c.z, h: b.h * c.z };
}

export function boxToWorld(c: Camera, v: View, b: Box): Box {
  const at = toWorld(c, v, v.flip ? { x: b.x + b.w, y: b.y } : b);
  return { ...at, w: b.w / c.z, h: b.h / c.z };
}

/** The part of the world on the screen, what lies under panels too, and `margin` of the screen's size around it. */
export function seen(c: Camera, v: View, margin = 0): Box {
  const w = v.size.w * margin;
  const h = v.size.h * margin;
  return boxToWorld(c, v, { x: -w, y: -h, w: v.size.w + 2 * w, h: v.size.h + 2 * h });
}

/** Another zoom with the place under `at` (on the screen) staying where it is. Every way to zoom goes through here. */
export function zoomAt(c: Camera, v: View, at: Spot, z: number): Camera {
  const to = clampZ(z);
  const p = toWorld(c, v, at);
  const m = middle(v);
  return { x: p.x - (way(v) * (at.x - m.x)) / to, y: p.y - (at.y - m.y) / to, z: to };
}

/** The ground follows the hand: `dx`, `dy` in px on the screen. */
export const panBy = (c: Camera, v: Pick<View, "flip">, dx: number, dy: number): Camera => ({ ...c, x: c.x - (way(v) * dx) / c.z, y: c.y - dy / c.z });

/** Px more above than below where one sees all of it: a name at the top keeps its size on the screen and grows out of its room. */
export const OVER = 12;
/** Where one sees all of `b` with `pad` px around it and `over` more above, never larger than `most`. */
export function fit(b: Box, { size, insets: i }: View, { most = 1, pad = 24, over = 0 }: { most?: number; pad?: number; over?: number } = {}): Camera {
  const w = Math.max(1, size.w - i.left - i.right - 2 * pad);
  const h = Math.max(1, size.h - i.top - i.bottom - 2 * pad - over);
  const z = clampZ(Math.min(most, w / Math.max(1, b.w), h / Math.max(1, b.h)));
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 - over / 2 / z, z };
}

/** The shortest way to where one sees `b` with `pad` px around it, at the same zoom; the same camera when one sees it.
 *  Of what is larger than the screen its beginning. */
export function bring(c: Camera, v: View, b: Box, pad = 32): Camera {
  const s = boxToScreen(c, v, b);
  const by = (from: number, size: number, least: number, most: number) => (from < least || size > most - least ? least - from : from + size > most ? most - from - size : 0);
  const dx = by(s.x, s.w, v.insets.left + pad, v.size.w - v.insets.right - pad);
  const dy = by(s.y, s.h, v.insets.top + pad, v.size.h - v.insets.bottom - pad);
  return dx || dy ? panBy(c, v, dx, dy) : c;
}

/** The next stop in or out. */
export function stop(z: number, step: 1 | -1): number {
  const all = step > 0 ? STOPS.filter((s) => s > z * 1.02) : STOPS.filter((s) => s < z * 0.98);
  return all.length ? (step > 0 ? all[0]! : all[all.length - 1]!) : z;
}

export function distanceOf(z: number, was?: Distance): Distance {
  const far = FAR * (was === "far" ? 1 + HOLD : was ? 1 - HOLD : 1);
  const near = NEAR * (was === "near" ? 1 - HOLD : was ? 1 + HOLD : 1);
  return z < far ? "far" : z < near ? "mid" : "near";
}

export const around = (boxes: Iterable<Box>): Box => {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const x of boxes) {
    l = Math.min(l, x.x);
    t = Math.min(t, x.y);
    r = Math.max(r, x.x + x.w);
    b = Math.max(b, x.y + x.h);
  }
  return l === Infinity ? { x: 0, y: 0, w: 0, h: 0 } : { x: l, y: t, w: r - l, h: b - t };
};
export const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });
/** Whether two boxes come nearer to each other than `gap`. */
export const meet = (a: Box, b: Box, gap = 0): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** How far two boxes are from each other, 0 when they meet. */
export const apart = (a: Box, b: Box): number => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
export const mid = (b: Box): Spot => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
