// What an answer brought lies in several places of the map when it does not fit in one view whose names can be read. Pure.

import type { Box } from "../../canvas/types";

export interface Came extends Box {
  id: string;
  /** What is new counts more than what only changed. */
  counts: number;
}

/** The places one goes through, each no larger than `w` by `h`: first the one with most in it, then the rest the same way. */
export function placesOf(came: readonly Came[], w: number, h: number): string[][] {
  const out: string[][] = [];
  let left = [...came];
  while (left.length) {
    let best: Came[] = [];
    let most = -1;
    // the fullest view can always be pushed until one of them stands at its left edge and one at its top
    for (const { x } of left)
      for (const { y } of left) {
        const here = left.filter((b) => b.x >= x && b.y >= y && b.x + b.w <= x + w && b.y + b.h <= y + h);
        const counts = here.reduce((n, b) => n + b.counts, 0);
        if (here.length && counts > most) [best, most] = [here, counts];
      }
    // larger than any view: it is a place of its own
    if (!best.length) best = [left[0]!];
    out.push(best.map((b) => b.id));
    left = left.filter((b) => !best.includes(b));
  }
  return out;
}
