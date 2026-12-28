// How the person last saw a design's map: which way each branch goes, and how it was put together, for each room it had.
// Kept in this browser, so that opening it again shows the same map and not a new one. Nothing of the design is kept but
// the names that were shown where an answer may bring something.

import type { Slot } from "./mapCrown";
import type { Stood } from "./mapPlan";
import { homesOf, type Homes } from "./mapRing";
import type { Scene } from "./mapScene";

export interface Kept {
  homes: Homes;
  /** By the room it had: when what stood beside the map is folded away and comes back, so does the map. */
  stood: Readonly<Record<string, Stood>>;
  /** The design as it was drawn last. */
  rev: number | null;
}
const KEY = "athena.lab.map3";
/** Rooms a map is remembered for. */
const ROOMS = 4;
const NEW: Kept = { homes: {}, stood: {}, rev: null };
export const roomOf = (width: number, height: number): string => `${width}x${height}`;

export function keptOf(space: string): Kept {
  try {
    const said = JSON.parse(localStorage.getItem(`${KEY}.${space}`) ?? "null") as Partial<Kept> | null;
    return said && typeof said.homes === "object" ? { homes: said.homes ?? {}, stood: said.stood ?? {}, rev: said.rev ?? null } : NEW;
  } catch {
    return NEW;
  }
}

/** The rooms it stood in, the newest last. */
export function stoodIn(had: Kept["stood"], room: string, stood: Stood): Record<string, Stood> {
  const rest = Object.entries(had).filter(([id]) => id !== room);
  return Object.fromEntries([...rest.slice(-(ROOMS - 1)), [room, stood]]);
}

export function keep(space: string, kept: Kept): void {
  try {
    localStorage.setItem(`${KEY}.${space}`, JSON.stringify(kept));
  } catch {
    // kept while the window is open
  }
}

/** The ways of the branches, and how they stood. One that came takes the place it was shown at, by its name; else one that
 *  was kept and is free. `anew`: another question is asked, and keeps no place of the one before. */
export function heirs(scene: Scene, had: Homes, stood: Stood | null, alias: ReadonlyMap<string, string>, anew = false): { homes: Homes; was: Stood | null } {
  const ids = new Set(scene.limbs.map((l) => l.id));
  const places = Object.keys(had).filter((id) => id.startsWith("new:"));
  const now = new Map<string, string>();
  const come = scene.limbs.filter((l) => !(l.id in had) && !l.id.startsWith("new:"));
  const seated = new Set<string>();
  const seat = (old: string | undefined, id: string) => {
    if (!old || !(old in had) || now.has(old)) return;
    now.set(old, id);
    seated.add(id);
  };
  for (const l of come) seat(alias.get(l.id) ?? places.find((id) => !now.has(id) && stood?.stands[id]?.names?.includes(l.name)), l.id);
  for (const l of come) if (!seated.has(l.id)) seat(places.find((id) => !now.has(id) && (anew || !ids.has(id))), l.id);
  const named = (id: string) => now.get(id) ?? id;
  const kept = Object.fromEntries(Object.entries(had).map(([id, h]) => [named(id), h]));
  const of = new Map(scene.limbs.flatMap((l) => [[l.id, l.id] as const, ...l.twigs.map((x) => [x.id, l.id] as const)]));
  const ties = new Map<string, number>();
  for (const { from, to } of scene.threads) {
    const key = [of.get(from), of.get(to)].sort().join("|");
    ties.set(key, (ties.get(key) ?? 0) + 1);
  }
  const homes = homesOf([...ids], (a, b) => ties.get([a, b].sort().join("|")) ?? 0, kept);
  // what was written here keeps its row under the id the daemon gave it
  const given = new Map([...alias].map(([theirs, mine]) => [mine, theirs]));
  const row = (s: Slot): Slot => ({ ...s, id: given.get(s.id) ?? s.id, up: s.up && (given.get(s.up) ?? s.up) });
  if (stood && given.size) stood = { ...stood, stands: Object.fromEntries(Object.entries(stood.stands).map(([id, s]) => [id, { ...s, down: s.down.map(row), up: s.up.map(row) }])) };
  if (!stood || !now.size) return { homes, was: stood };
  const each = <T,>(row: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(row).map(([id, x]) => [named(id), x]));
  const sides = Object.fromEntries(Object.entries(stood.sides).map(([dir, s]) => [dir, s && { ...s, ids: s.ids.map(named) }]));
  return { homes, was: { ...stood, hubs: each(stood.hubs), split: each(stood.split), stands: each(stood.stands), sides, order: stood.order.map(named) } };
}
