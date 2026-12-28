// Where the person put things, laid over what the look arranged. A thing that was put somewhere stands there; one that
// was not stands where the look says, in its area, wherever the area was put. Pure.

import { apart, around, grow, meet, mid } from "../../canvas/camera";
import type { Box, Size, Spot } from "../../canvas/types";
import type { Arrangement, AreaPlace } from "./look";
import type { Sizes } from "./measure";
import type { Scene } from "./scene";

/** The middle of the design, among the ids of `Spots`. */
export const HEART = "heart";
/** Where a thing or the middle was put: its top left corner, in px at 100 %. Of an area it is where its name stands: its
 *  ground grows with what comes into it, and its name does not move for that. */
export type Spots = ReadonlyMap<string, Spot>;

/** Px from its area's ground up to which a thing is still taken for a part of it. */
const NEAR = 320;
/** Px around all of it, and between things no look gave a place to. */
const AROUND = 40;
const GAP = 24;

/** The free place nearest to `to`, touching none of `hard`. There is always one: outside of all of them. */
export function aside({ w, h }: Size, to: Spot, hard: readonly Box[], gap: number): Box {
  const xs = [to.x - w / 2, ...hard.flatMap((o) => [o.x - w - gap, o.x + o.w + gap])];
  const ys = [to.y - h / 2, ...hard.flatMap((o) => [o.y - h - gap, o.y + o.h + gap])];
  let [best, far] = [{ x: to.x, y: to.y, w, h }, Infinity];
  for (const x of xs)
    for (const y of ys) {
      const d = Math.hypot(x + w / 2 - to.x, y + h / 2 - to.y);
      if (d < far && !hard.some((o) => meet(o, { x, y, w, h }, gap - 1))) [best, far] = [{ x, y, w, h }, d];
    }
  return best;
}
/** The middle of what an idea would touch. */
export function nearOf(near: readonly string[] | undefined, boxes: ReadonlyMap<string, Box>, areas: ReadonlyMap<string, { box: Box }>, heart: Box): Spot {
  const of = (near ?? []).flatMap((id) => boxes.get(id) ?? areas.get(id)?.box ?? []);
  return mid(of.length ? around(of) : heart);
}
/** Px between an idea and the ground of an area. */
export const ASIDE = 46;

/** A look has a place for every thing of an area. An idea stands outside of all areas, near what it would touch; what a look
 *  forgot stands under all the rest: nothing of a design is ever not there. `names`: the room of the areas' names. */
export function seated(given: Arrangement, scene: Scene, sizes: Sizes, names: readonly Box[] = []): Arrangement {
  const ideas = [...scene.things.values()].filter((t) => t.kind === "idea" && sizes.has(t.id));
  let at = given;
  if (ideas.length) {
    const boxes = new Map([...given.boxes].filter(([id]) => scene.things.get(id)?.kind !== "idea"));
    const hard = [given.heart, ...names, ...[...given.areas.values()].map((a) => a.box)];
    for (const t of ideas) {
      const box = aside(sizes.get(t.id)!, nearOf(t.near, boxes, given.areas, given.heart), hard, ASIDE);
      boxes.set(t.id, box);
      hard.push(box);
    }
    at = { ...given, boxes, bounds: around([given.bounds, ...ideas.map((t) => grow(boxes.get(t.id)!, AROUND))]) };
  }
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

export function placed(at: Arrangement, scene: Scene, spots: Spots): Arrangement {
  if (!spots.size) return at;
  const boxes = new Map(at.boxes);
  const areas = new Map(at.areas);
  for (const [id, a] of at.areas) {
    const to = spots.get(id) ?? a.head;
    const [dx, dy] = [to.x - a.head.x, to.y - a.head.y];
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
    areas.set(id, { ...a, head, box: groundOf(a, { ...a.box, x: a.box.x + dx, y: a.box.y + dy }, ids.map((t) => at.boxes.get(t)!), ids.map((t) => boxes.get(t)!), head) });
  }
  for (const [id, b] of at.boxes) {
    const own = spots.get(id);
    if (own && !scene.things.get(id)?.area) boxes.set(id, { ...b, x: own.x, y: own.y });
  }
  const heart = spots.has(HEART) ? { ...at.heart, ...spots.get(HEART)! } : at.heart;
  return { boxes, areas, heart, bounds: grow(around([heart, ...[...areas.values()].map((a) => a.box), ...boxes.values()]), AROUND) };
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
  /** The area carried as one, and where its name stands. */
  area: { id: string; head: Spot } | null;
}

/** Where the load stands when it was carried `by`: what the owner of the map keeps. Of an area only its name and what
 *  was put somewhere in it before; the rest comes along by itself. */
export function carriedTo({ things, area }: Load, by: Spot, spots: Spots): Map<string, Spot> {
  const out = new Map<string, Spot>();
  if (area) out.set(area.id, { x: area.head.x + by.x, y: area.head.y + by.y });
  for (const [id, b] of things) if (!area || spots.has(id)) out.set(id, { x: b.x + by.x, y: b.y + by.y });
  return out;
}
