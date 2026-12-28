// Which projects stand in the bar, and in what order: a project keeps its place from visit to visit, so a hand
// finds it where it was. Kept on this computer.

import { localKey } from "../../lib/local";

/** How many projects stand in the rail before the rest go to "More". */
export const RAIL_MAX = 5;
const KEY = "athena.lumen.rail";

/**
 * The rail after a visit: those of `kept` that are still there, each in its place. The open project joins at
 * the end, or takes the place of the one used longest ago when the rail is full; free places are filled by
 * use. `byUse` holds what may stand there, the last used first (the open one always).
 */
export function settled(kept: readonly string[], open: string | null, byUse: readonly string[]): string[] {
  const rail = kept.filter((id, i) => byUse.includes(id) && kept.indexOf(id) === i).slice(0, RAIL_MAX);
  if (open && byUse.includes(open) && !rail.includes(open)) {
    if (rail.length < RAIL_MAX) rail.push(open);
    else {
      const oldest = [...byUse].reverse().find((id) => rail.includes(id))!;
      rail[rail.indexOf(oldest)] = open;
    }
  }
  return [...rail, ...byUse.filter((id) => !rail.includes(id))].slice(0, RAIL_MAX);
}

export function readRail(): string[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(localKey(KEY)) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function keepRail(rail: readonly string[]): void {
  try {
    window.localStorage.setItem(localKey(KEY), JSON.stringify(rail));
  } catch {
    // storage blocked: the places hold until the window closes
  }
}
