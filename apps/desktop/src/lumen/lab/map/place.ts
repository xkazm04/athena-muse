// Where the person put things, laid over what the look arranged. A thing that was put somewhere stands there; one that
// was not stands where the look says, in its area, wherever the area was put. Pure.

import { apart, around, grow, meet } from "../../canvas/camera";
import type { Box, Spot } from "../../canvas/types";
import type { Arrangement, AreaPlace } from "./look";
import type { Sizes } from "./measure";
import type { Scene } from "./scene";

/** The middle of the design, among the ids of `Spots`. */
export const HEART = "heart";
/** Where a thing, an area or the middle was put: its top left corner, in px at 100 %. An area's is the corner of the
 *  ground the look gives it. */
export type Spots = ReadonlyMap<string, Spot>;

export interface Placed extends Arrangement {
  /** The corner each area has, for `Spots`: its ground may have grown to one side with what was put there. */
  corners: ReadonlyMap<string, Spot>;
}

/** Px from its area's ground up to which a thing is still taken for a part of it. */
const NEAR = 320;
/** Px around all of it, and between things no look gave a place to. */
const AROUND = 40;
const GAP = 24;

/** A look has a place for every thing of an area. What belongs to none, and what it forgot, stands under all the rest:
 *  nothing of a design is ever not there. */
export function seated(at: Arrangement, scene: Scene, sizes: Sizes): Arrangement {
  const left = [...scene.things.keys()].filter((id) => !at.boxes.has(id) && sizes.has(id));
  if (!left.length) return at;
  const all = around([at.heart, ...[...at.areas.values()].map((a) => a.box), ...at.boxes.values()]);
  const boxes = new Map(at.boxes);
  let [x, y, high] = [all.x, all.y + all.h + 4 * GAP, 0];
  for (const id of left) {
    const { w, h } = sizes.get(id)!;
    if (x > all.x && x + w > all.x + Math.max(all.w, w)) [x, y, high] = [all.x, y + high + GAP, 0];
    boxes.set(id, { x, y, w, h });
    x += w + GAP;
    high = Math.max(high, h);
  }
  return { ...at, boxes, bounds: grow(around([at.bounds, ...boxes.values()]), 0) };
}

/** The ground of an area: with the margins the look gave it around what stands near. What was put far away stands alone:
 *  a ground that reached that far would lie under other areas. */
function groundOf(place: AreaPlace, base: Box, was: readonly Box[], now: readonly Box[], head: Spot): Box {
  const own = around(was);
  const m = was.length ? { l: own.x - place.box.x, t: own.y - place.box.y, r: place.box.x + place.box.w - own.x - own.w, b: place.box.y + place.box.h - own.y - own.h } : { l: 0, t: 0, r: 0, b: 0 };
  // it begins with what nobody moved
  const still = now.filter((b, i) => Math.abs(b.x - was[i]!.x - (base.x - place.box.x)) < 0.01 && Math.abs(b.y - was[i]!.y - (base.y - place.box.y)) < 0.01);
  if (still.length === now.length) return base;
  const name = { ...head, w: 0, h: 0 };
  const left = now.filter((b) => !still.includes(b)).sort((a, b) => apart(a, name) - apart(b, name));
  if (!still.length && apart(left[0]!, name) > NEAR) return base;
  let held = around(still.length ? still : left.splice(0, 1));
  for (let i = 0; i < left.length; ) {
    if (apart(left[i]!, held) > NEAR) i++;
    else {
      held = around([held, ...left.splice(i, 1)]);
      i = 0;
    }
  }
  const box = { x: held.x - m.l, y: held.y - m.t, w: held.w + m.l + m.r, h: held.h + m.t + m.b };
  // its name stays on it, if the look sets it there
  return meet(grow(place.box, 1), { ...place.head, w: 0, h: 0 }) ? around([box, name]) : box;
}

export function placed(at: Arrangement, scene: Scene, spots: Spots): Placed {
  const corners = new Map<string, Spot>([...at.areas].map(([id, a]) => [id, { x: a.box.x, y: a.box.y }]));
  if (!spots.size) return { ...at, corners };
  const boxes = new Map(at.boxes);
  const areas = new Map(at.areas);
  for (const [id, a] of at.areas) {
    const to = spots.get(id) ?? a.box;
    corners.set(id, { x: to.x, y: to.y });
    const [dx, dy] = [to.x - a.box.x, to.y - a.box.y];
    const ids = (scene.areas.find((x) => x.id === id)?.things ?? []).filter((t) => at.boxes.has(t));
    let changed = !!(dx || dy);
    for (const t of ids) {
      const [b, own] = [at.boxes.get(t)!, spots.get(t)];
      if (own ? own.x === b.x && own.y === b.y : !dx && !dy) continue;
      changed = true;
      boxes.set(t, { ...b, x: own?.x ?? b.x + dx, y: own?.y ?? b.y + dy });
    }
    if (!changed) continue;
    const head = { x: a.head.x + dx, y: a.head.y + dy };
    areas.set(id, { ...a, head, box: groundOf(a, { ...a.box, x: to.x, y: to.y }, ids.map((t) => at.boxes.get(t)!), ids.map((t) => boxes.get(t)!), head) });
  }
  for (const [id, b] of at.boxes) {
    const own = spots.get(id);
    if (own && !scene.things.get(id)?.area) boxes.set(id, { ...b, x: own.x, y: own.y });
  }
  const heart = spots.has(HEART) ? { ...at.heart, ...spots.get(HEART)! } : at.heart;
  return { boxes, areas, heart, corners, bounds: grow(around([heart, ...[...areas.values()].map((a) => a.box), ...boxes.values()]), AROUND) };
}

/** Each of `ids` with all that hangs under it. */
export function withHanging(ids: Iterable<string>, scene: Scene): Set<string> {
  const out = new Set<string>();
  const take = (id: string) => {
    if (out.has(id)) return;
    out.add(id);
    for (const under of scene.hangs.get(id) ?? []) take(under);
  };
  for (const id of ids) take(id);
  return out;
}

/** What is carried: things from where they stand, or a whole area. */
export interface Load {
  things: ReadonlyMap<string, Box>;
  /** The area carried as one, and its corner. */
  area: { id: string; corner: Spot } | null;
}

/** Where the load stands when it was carried `by`: what the owner of the map keeps. Of an area only its corner and what
 *  was put somewhere in it before; the rest comes along by itself. */
export function carriedTo({ things, area }: Load, by: Spot, spots: Spots): Map<string, Spot> {
  const out = new Map<string, Spot>();
  if (area) out.set(area.id, { x: area.corner.x + by.x, y: area.corner.y + by.y });
  for (const [id, b] of things) if (!area || spots.has(id)) out.set(id, { x: b.x + by.x, y: b.y + by.y });
  return out;
}
