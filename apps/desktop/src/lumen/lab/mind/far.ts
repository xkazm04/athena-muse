// How large names are drawn from far away: the middle and the areas keep their size on the screen while everything else
// shrinks, as far as they find room. The heaviest area comes first; one that finds none at a size one can read gives way. Pure.

import type { Box } from "../../canvas/types";
import type { Laid, Placed } from "./arrange";
import { TYPE } from "./size";
import { HEART, type Tree } from "./tree";

/** Nearer than these one sees the areas' names and branches only, or all but what lies furthest out. */
export const FAR = 0.4;
export const MID = 0.56;
/** Px the letters of an area and of the middle keep on the screen, and the fewest they are drawn with. */
const KEEPS = { area: 15.7, heart: 18.5 };
const FEWEST = 12;
/** Px on the screen between two names. */
const AIR = 3;

/** How many times larger than the rest a name is drawn, 0 where it gives way; and which of its ends stays where it is. */
export interface Size {
  by: number;
  /** Not the end its branch would have it hold: there it would lie over another. */
  turned?: boolean;
}
/** Where a name is drawn at that size: the middle's grows from its middle. */
export function drawnAt(id: string, p: Placed, { by, turned = false }: Size, laid: Laid, tree: Tree): Box {
  const [w, th] = [(id === HEART ? p.w : p.tw) * by, p.th * by];
  if (id === HEART) return { x: p.x + (p.w - w) / 2, y: p.y + (p.h - th) / 2, w, h: th };
  const left = tree.twigs.get(id)!.side < 0;
  // its words are often less wide than what is said under them
  const x = left ? p.x + p.w - p.tw : p.x;
  return { x: (left !== !!laid.roots.get(id)?.rise) !== turned ? x + p.tw - w : x, y: p.y + p.th - th, w, h: th };
}
const hits = (a: Box, b: Box, air: number): boolean => a.x < b.x + b.w + air && b.x < a.x + a.w + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;

/** How the middle's and every area's name is drawn at that zoom. */
export function sizesFrom(z: number, laid: Laid, tree: Tree): Map<string, Size> {
  const to = new Map<string, Size>();
  const least = { area: Math.max(1, FEWEST / TYPE.area.size / z), heart: Math.max(1, FEWEST / TYPE.heart.size / z) };
  const most = { area: Math.max(1, KEEPS.area / TYPE.area.size / z), heart: Math.max(1, KEEPS.heart / TYPE.heart.size / z) };
  const heart = laid.at.get(HEART);
  const areas = tree.areas.filter((id) => laid.at.has(id));
  const box = (id: string, s: Size) => drawnAt(id, laid.at.get(id)!, s, laid, tree);
  const lies = (id: string, s: Size) => taken.some((b) => hits(b, box(id, s), AIR / z));
  // what is still drawn at its own size is never written over
  const taken: Box[] = z < FAR ? [] : [...laid.at].flatMap(([id, p]) => (["one", "ask", ...(z < MID ? [] : ["sub", "idea"])].includes(tree.twigs.get(id)!.kind) ? [p] : []));
  const grow = (id: string, from: number, up: number): Size => {
    for (let by = up; by > from; by -= (up - from) / 6 + 0.001) {
      if (!lies(id, { by })) return { by };
      if (id !== HEART && !lies(id, { by, turned: true })) return { by, turned: true };
    }
    // at its own size it stands where it was given room
    if (from === 1 || !lies(id, { by: from })) return { by: from };
    return { by: lies(id, { by: from, turned: true }) ? 0 : from, turned: true };
  };
  if (heart) taken.push(box(HEART, { by: least.heart }));
  const weight = (id: string) => tree.twigs.get(id)!.below;
  for (const id of [...areas].sort((a, b) => weight(b) - weight(a))) {
    const s = most.area > 1 ? grow(id, least.area, most.area) : { by: 1 };
    to.set(id, s);
    if (s.by) taken.push(box(id, s));
  }
  if (heart) {
    taken.splice(taken.length - [...to.values()].filter((s) => s.by).length - 1, 1);
    to.set(HEART, { by: grow(HEART, least.heart, most.heart).by || least.heart });
  }
  return to;
}
