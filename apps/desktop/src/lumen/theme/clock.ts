// The light of the day (ADR 0109): what the window wears when the person let their own clock decide. Pearl
// while it is day, Dune at dusk, Lumen at night. The hours are the same all year and everywhere: a window
// that changed with the season would surprise more often than it would please.

import type { Palette } from "./palette";

/** From this hour on it is day, dusk, night. */
export const DAY_FROM = 7;
export const DUSK_FROM = 17;
export const NIGHT_FROM = 21;

export function paletteAt(at: Date): Palette {
  const h = at.getHours();
  if (h >= DAY_FROM && h < DUSK_FROM) return "pearl";
  if (h >= DUSK_FROM && h < NIGHT_FROM) return "dune";
  return "lumen";
}

/** How long until the light changes next, in milliseconds; never 0. */
export function untilNextLight(at: Date): number {
  const next = new Date(at);
  const h = at.getHours();
  const hour = [DAY_FROM, DUSK_FROM, NIGHT_FROM].find((x) => x > h);
  if (hour === undefined) next.setDate(next.getDate() + 1);
  next.setHours(hour ?? DAY_FROM, 0, 0, 0);
  return Math.max(1000, next.getTime() - at.getTime());
}
