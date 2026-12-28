// What a person does to the map by hand, as the changes the daemon takes: where a new thought goes, what letting go
// of a carried decision means, and what would be refused, said before it is sent. Pure.

import type { Lab, LabChange } from "../../../lib/contract";
import { areaOf, nameOf, pointOf } from "../model";
import { move, regroup, tie } from "./hand";
import { DROP, SAY } from "./map.words";

/** The daemon's longest name of an area, in letters, and the longest words about one. */
export const AREA_NAME = 30;
export const AREA_SAYS = 90;

/** A name as the daemon compares it. */
export const bare = (name: string): string => name.trim().toLocaleLowerCase();
/** Whether a name is there already among the decisions, or among the areas: the daemon takes each only once. */
export const taken = (those: readonly { id: string; name: string }[], name: string, but?: string): boolean => those.some((p) => p.id !== but && bare(p.name) === bare(name));

/** Where a new thought stands: in the area and the group of the one it is put beside. It rests on nothing then: only one
 *  that is put on another is tied, and that is said before. */
export interface Seat {
  area: string;
  up: string | null;
  group: string | null;
}
export function besides(lab: Lab, id: string): Seat | null {
  const p = pointOf(lab, id);
  if (p) return { area: p.area, up: null, group: p.group ?? null };
  return areaOf(lab, id) ? { area: id, up: null, group: null } : null;
}
export function unders(lab: Lab, id: string): Seat | null {
  const p = pointOf(lab, id);
  return p ? { area: p.area, up: p.id, group: null } : areaOf(lab, id) ? { area: id, up: null, group: null } : null;
}

/** What the pointer carries something over. */
export interface Over {
  id?: string | null;
  area?: string | null;
  group?: string | null;
}
export interface Dropped {
  changes: LabChange[];
  words: string;
  /** What it lands on, to be lit. */
  on: string | null;
}

/** What letting go of `id` there would do; no changes where it would do nothing. */
export function dropOf(lab: Lab, id: string, over: Over): Dropped {
  const none = (words = DROP.none): Dropped => ({ changes: [], words, on: null });
  const own = pointOf(lab, id);
  if (!own) return none();
  const to = over.id ? pointOf(lab, over.id) : undefined;
  if (to) {
    if (to.id === id) return none();
    if (lab.links.some((l) => (l.point === id && l.on === to.id) || (l.point === to.id && l.on === id))) return none(SAY.tied);
    return { changes: [tie(id, to.id)], words: DROP.tie(to.name), on: to.id };
  }
  if (over.group && over.area === own.area && over.group !== own.group) return { changes: [regroup(id, over.group)], words: DROP.group(over.group), on: over.area };
  if (over.area && over.area !== own.area && areaOf(lab, over.area)) return { changes: [move(id, over.area)], words: DROP.move(nameOf(lab, over.area)!), on: over.area };
  return none();
}
