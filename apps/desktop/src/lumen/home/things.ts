// The things that wait on the person, in the daemon's one order, and the places they belong to. Free of the main
// window's store, so her small window tells them in the same words (ADR 0225).

import type { HomeView, HomeWait, SpaceSummary } from "../../lib/contract";

/** Where it belongs. A need that was not kept yet is a place like a project; core has none. */
export interface Where {
  id: string;
  name: string;
  hue: number;
  once: boolean;
  space: SpaceSummary;
}
export type Places = ReadonlyMap<string, Where>;

export function placesOf(spaces: readonly SpaceSummary[], needs: readonly SpaceSummary[]): Places {
  const all = new Map<string, Where>();
  for (const space of [...needs, ...spaces]) all.set(space.id, { id: space.id, name: space.name, hue: space.character?.hue ?? space.hue, once: space.life === "once", space });
  return all;
}

/** What waits on the person, or what her schedules found and nobody has looked at. */
export interface Thing extends Omit<HomeWait, "day" | "kind"> {
  kind: HomeWait["kind"] | "found";
  key: string;
  where: Where | null;
  /** When it began to wait; null when nobody knows. */
  from: number | null;
  /** The day it was due, by any moment of it, where only a day was given. */
  day: number | null;
}
export type Wait = Thing & { kind: HomeWait["kind"] };

export const timeOf = (iso: string | undefined): number | null => {
  const at = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(at) ? null : at;
};

/** A day that was given without an hour: its noon on this computer's clock. */
export const dayOf = (day: string | undefined): number | null => timeOf(day && `${day}T12:00:00`);

export function thingsOf(view: HomeView, places: Places): Wait[] {
  return view.waits.map((w) => ({ ...w, key: [w.kind, w.space_id, w.ref, w.when].filter((x) => x !== undefined).join(":"), where: places.get(w.space_id) ?? null, from: timeOf(w.since), day: dayOf(w.day) }));
}

/** What is told as one because there is much of it, each by itself: gone through one after the other. */
export function restOf(thing: Thing, places: Places): Wait[] {
  return (thing.rest ?? []).map((r, i) => ({ ...r, kind: "behind", since: undefined, key: `rest:${r.space_id}:${r.ref || i}`, where: places.get(r.space_id) ?? null, from: null, day: dayOf(r.day) }));
}
/** Much that is behind its day, over projects or in one of them: it has no name of its own. */
export const isMany = (thing: Thing): boolean => thing.kind === "behind" && !thing.title && !thing.sealed && !!thing.rest;

/** It belongs to several projects at once: no single one is named beside it. */
export const isOfMany = (thing: Thing): boolean => isMany(thing) && !thing.space_id;
