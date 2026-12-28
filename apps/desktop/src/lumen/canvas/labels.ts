// Which names have room. From far away not every name can be read, and names over names can be read by nobody: the
// weightiest come first, and one stays away when it would touch another. Pure.

import { meet, toScreen } from "./camera";
import type { Box, Camera, Spot, View } from "./types";

export interface Label {
  id: string;
  /** Where in the world it stands. */
  at: Spot;
  /** Its box on the screen from there, in px: labels keep their size at every zoom. */
  dx: number;
  dy: number;
  w: number;
  h: number;
  /** The higher, the sooner it gets its room. */
  rank: number;
}

const onScreen = (l: Label, c: Camera, v: View): Box => {
  const p = toScreen(c, v, l.at);
  return { x: p.x + l.dx, y: p.y + l.dy, w: l.w, h: l.h };
};

/** The labels that can stand there, `gap` px apart. `was`: those that stood there before get their room first among
 *  equals, so that a small step of the zoom does not change them. `taken`: boxes on the screen nothing may cover. */
export function roomy(labels: readonly Label[], c: Camera, v: View, { gap = 10, was, taken = [] }: { gap?: number; was?: ReadonlySet<string>; taken?: readonly Box[] } = {}): Set<string> {
  const out = new Set<string>();
  const boxes = [...taken];
  const lead = (l: Label) => l.rank + (was?.has(l.id) ? 0.5 : 0);
  for (const l of [...labels].sort((a, b) => lead(b) - lead(a) || (a.id < b.id ? -1 : 1))) {
    const box = onScreen(l, c, v);
    if (boxes.some((b) => meet(b, box, gap))) continue;
    boxes.push(box);
    out.add(l.id);
  }
  return out;
}
