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
  /** Another shape it may take where the first finds no room: on one line instead of two. */
  or?: Size;
  /** Boxes on the screen it stays out of with its middle while there is room elsewhere: what is not its own. */
  shuns?: readonly Box[];
  /** Where it is at home though one of those lies there too: areas may overlap. */
  home?: Box;
  /** Where it has to stand whole, on the screen, and what it may not cover there; no room, and it stays away. */
  inside?: Box;
  clear?: readonly Box[];
  /** Its row is low: it is tried at every few px up and down, and on one line rather than farther away. */
  fine?: boolean;
  /** Px between it and what it names at most; no number: as far as it takes. */
  away?: number;
}

/** Where a label has its middle in the world, and which of its shapes it has. */
export type Stands = Spot & Size;

/** Px between two names, and from a name to the edge of what is free. */
const GAP = 4;
const EDGE = 8;
/** Steps to each side that are tried. */
const TRIES = 9;

/** Moved as far as it must to stand whole in what is free of the window, and no further. One that is larger than that begins
 *  where it begins. */
export function within(b: Box, { size, insets: i }: View): Box {
  const by = (from: number, long: number, least: number, most: number) => Math.max(least - from, Math.min(0, most - from - long));
  return { ...b, x: b.x + by(b.x, b.w, i.left + EDGE, size.w - i.right - EDGE), y: b.y + by(b.y, b.h, i.top + EDGE, size.h - i.bottom - EDGE) };
}

const holds = (a: Box, b: Box) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;

/** The nearest place to its thing where it touches nothing, in the first of its shapes that finds one. When each would lie
 *  over what is not its own, the shape that stays nearest: farther away it would be read as the name of something else. */
function nearest(l: Label, own: Box, v: View, boxes: readonly Box[]): Box | null {
  const shapes = l.or ? [l, l.or] : [l];
  const inside = (p: Spot, b: Box) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
  const astray = (p: Spot, shuns: readonly Box[]) => !(l.home && inside(p, l.home)) && shuns.some((b) => inside(p, b));
  const look = ({ w, h }: Size, shuns: readonly Box[]): { box: Box; far: number } | null => {
    let best: Box | null = null;
    let least = Infinity;
    const [x, y] = [own.x + (own.w - w) / 2, own.y + (own.h - h) / 2];
    const by = l.fine ? 4 : 1;
    const [sx, sy] = [Math.max(20, (w + own.w) / 2 / 4), Math.max(8, h / 4) / by];
    for (let i = -TRIES; i <= TRIES; i++)
      for (let j = -TRIES * by; j <= TRIES * by; j++) {
        const box = within({ x: x + i * sx, y: y + j * sy, w, h }, v);
        const far = Math.hypot(box.x - x, box.y - y);
        if (far >= least || (l.inside && !holds(l.inside, box)) || l.clear?.some((b) => meet(b, box)) || (l.away !== undefined && !meet(grow(own, l.away + 1), box)) || boxes.some((b) => meet(b, box, GAP)) || astray({ x: box.x + w / 2, y: box.y + h / 2 }, shuns)) continue;
        best = box;
        least = far;
      }
    return best && { box: best, far: least };
  };
  if (l.fine) return shapes.flatMap((s) => look(s, l.shuns ?? []) ?? look(s, []) ?? []).sort((a, b) => a.far - b.far)[0]?.box ?? null;
  if (l.shuns?.length)
    for (const shape of shapes) {
      const found = look(shape, l.shuns);
      if (found) return found.box;
    }
  const all = shapes.flatMap((s) => look(s, []) ?? []);
  if (!l.shuns?.length) return all[0]?.box ?? null;
  return all.sort((a, b) => a.far - b.far)[0]?.box ?? null;
}

/** Where the middle of each label stands in the world, for those that have room. `was`: those that stood there before get
 *  theirs first among equals, so that a small step of the zoom does not change them. `taken`: boxes on the screen that no
 *  name may cover. */
export function roomy(labels: readonly Label[], c: Camera, v: View, { was, taken = [] }: { was?: ReadonlyMap<string, unknown>; taken?: readonly Box[] } = {}): Map<string, Stands> {
  const out = new Map<string, Stands>();
  const boxes = [...taken];
  const lead = (l: Label) => l.rank + (was?.has(l.id) ? 0.5 : 0);
  for (const l of [...labels].sort((a, b) => lead(b) - lead(a) || (a.id < b.id ? -1 : 1))) {
    const own = boxToScreen(c, v, l.of);
    const box = nearest(l, own, v, boxes);
    if (!box) continue;
    boxes.push(box);
    out.set(l.id, { ...toWorld(c, v, { x: box.x + box.w / 2, y: box.y + box.h / 2 }), w: box.w, h: box.h });
  }
  return out;
}
