// Looking from nearer or farther: the map's room grows and its letters stay, so more of it has place, first the names
// and then their texts. What is under the pointer stays under it. Pure.

import type { Show } from "./mapCrown";
import type { P, Plan } from "./mapPlan";

/** `z`: how many windows wide the map is; under one only what matters is shown, in the window's own size. `x`, `y`:
 *  where the window's corner lies on it. */
export interface Near {
  z: number;
  x: number;
  y: number;
}
export const REST: Near = { z: 1, x: 0, y: 0 };
export const FAR: Near = { z: 0, x: 0, y: 0 };
export const NEAREST = 2.6;
/** From here on the texts are read under their names. */
const TEXTS = 1.5;
/** Turns of a wheel that double the size. */
const DOUBLE = 520;

/** `inside`: an area is in the middle, and says its texts as soon as they have room. */
export const showAt = (z: number, inside = false): Show => (z < 1 ? "few" : inside || z >= TEXTS ? "texts" : "names");

/** One turn of a wheel, or one key, in or out. Close to its ends it stops there, so that the whole map is easy to find
 *  again. */
export function stepped(z: number, delta: number): number {
  const out = delta > 0;
  if (z < 1) return out ? 0 : 1;
  if (z <= 1 && out) return 0;
  const next = z * 2 ** (-delta / DOUBLE);
  if (next < 1.04) return z <= 1.04 && out ? 0 : 1;
  return Math.min(NEAREST, next);
}

/** The thing on the map nearest to a point of the window, to be held there. */
export function anchorOf(plan: Plan, near: Near, at: P): { id: string; dx: number; dy: number } | null {
  let best: { id: string; dx: number; dy: number } | null = null;
  let least = Infinity;
  const see = (id: string, x: number, y: number, w: number, h: number, dir: 1 | -1) => {
    const [sx, sy] = [x - near.x, y - near.y];
    const [left, right] = dir === 1 ? [sx, sx + w] : [sx - w, sx];
    const far = Math.max(left - at.x, 0, at.x - right) + 2 * Math.max(sy - at.y, 0, at.y - sy - h);
    if (far >= least) return;
    least = far;
    best = { id, dx: at.x - sx, dy: at.y - sy };
  };
  for (const l of plan.limbs) {
    see(l.id, l.name.x, l.name.y, l.name.wide, l.name.h, l.dir);
    for (const t of l.twigs) if (!t.bud) see(t.id, t.x, t.y, t.wide, t.h, t.dir);
  }
  const { x, y, rx, ry } = plan.lens;
  see("", x - rx, y - ry, rx * 2, ry * 2, 1);
  return best;
}

/** Where the window has to lie on `plan` for the anchor to be where it was; no farther out than a little over its
 *  edges. */
export function heldAt(plan: Plan, z: number, anchor: { id: string; dx: number; dy: number } | null, at: P, window: { width: number; height: number }): Near {
  if (z <= 1) return { z, x: 0, y: 0 };
  let spot: P | null = null;
  for (const l of plan.limbs) {
    if (l.id === anchor?.id) spot = l.name;
    for (const t of l.twigs) if (t.id === anchor?.id) spot = t;
  }
  if (!spot && anchor?.id === "") spot = { x: plan.lens.x - plan.lens.rx, y: plan.lens.y - plan.lens.ry };
  const x = spot ? spot.x + anchor!.dx - at.x : at.x * (z - 1);
  const y = spot ? spot.y + anchor!.dy - at.y : at.y * (z - 1);
  return within({ z, x, y }, window);
}

/** Never farther than a little over the map's edges. */
export function within({ z, x, y }: Near, { width, height }: { width: number; height: number }): Near {
  if (z <= 1) return { z, x: 0, y: 0 };
  const over = 90 * Math.min(1, z - 1);
  return { z, x: Math.min(Math.max(x, -over), width * (z - 1) + over), y: Math.min(Math.max(y, -over), height * (z - 1) + over) };
}

/** Where the window goes so that a thing is seen whole, with some room around it. */
export function toSee(near: Near, box: { x: number; y: number; w: number; h: number }, window: { width: number; height: number }, air = 28): Near {
  if (near.z <= 1) return near;
  const x = Math.min(Math.max(near.x, box.x + box.w + air - window.width), box.x - air);
  const y = Math.min(Math.max(near.y, box.y + box.h + air - window.height), box.y - air);
  return within({ ...near, x, y }, window);
}
