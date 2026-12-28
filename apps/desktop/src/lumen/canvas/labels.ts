// Which names have room, and where. From far away not every name can be read, and names over names can be read by nobody:
// the weightiest come first, each at its own thing or as near to it as there is room, and one stays away when it would
// touch another. Pure.

import { boxToScreen, grow, meet, toWorld } from "./camera";
import type { Box, Camera, Size, Spot, View } from "./types";

export interface Label extends Size {
  id: string;
  /** What it names, in the world; its own size is px on the screen, the same at every zoom. */
  of: Box;
  /** The higher, the sooner it gets its room. */
  rank: number;
  /** Px between it and what it names at most; no number: as far as it takes. */
  away?: number;
}

/** Px between two names, and from a name to the edge of what is free. */
const GAP = 6;
const EDGE = 8;
/** Steps to each side that are tried. */
const TRIES = 7;

/** Moved as far as it must to stand whole in what is free of the window, and no further. One that is larger than that begins
 *  where it begins. */
export function within(b: Box, { size, insets: i }: View): Box {
  const by = (from: number, long: number, least: number, most: number) => Math.max(least - from, Math.min(0, most - from - long));
  return { ...b, x: b.x + by(b.x, b.w, i.left + EDGE, size.w - i.right - EDGE), y: b.y + by(b.y, b.h, i.top + EDGE, size.h - i.bottom - EDGE) };
}

/** Where the middle of each label stands in the world, for those that have room. `was`: those that stood there before get
 *  theirs first among equals, so that a small step of the zoom does not change them. `taken`: boxes on the screen that no
 *  name may cover. */
export function roomy(labels: readonly Label[], c: Camera, v: View, { was, taken = [] }: { was?: ReadonlyMap<string, unknown>; taken?: readonly Box[] } = {}): Map<string, Spot> {
  const out = new Map<string, Spot>();
  const boxes = [...taken];
  const lead = (l: Label) => l.rank + (was?.has(l.id) ? 0.5 : 0);
  for (const l of [...labels].sort((a, b) => lead(b) - lead(a) || (a.id < b.id ? -1 : 1))) {
    const own = boxToScreen(c, v, l.of);
    const [x, y] = [own.x + (own.w - l.w) / 2, own.y + (own.h - l.h) / 2];
    const [sx, sy] = [Math.max(24, (l.w + own.w) / 2 / 3), Math.max(12, (l.h + GAP) / 2)];
    let best: { box: Box; far: number } | null = null;
    for (let i = -TRIES; i <= TRIES; i++)
      for (let j = -TRIES; j <= TRIES; j++) {
        const box = within({ x: x + i * sx, y: y + j * sy, w: l.w, h: l.h }, v);
        const far = Math.hypot(box.x - x, box.y - y);
        if (best && far >= best.far) continue;
        if (l.away !== undefined && !meet(grow(own, l.away + 1), box)) continue;
        if (boxes.some((b) => meet(b, box, GAP))) continue;
        best = { box, far };
      }
    if (!best) continue;
    boxes.push(best.box);
    out.set(l.id, toWorld(c, v, { x: best.box.x + l.w / 2, y: best.box.y + l.h / 2 }));
  }
  return out;
}
