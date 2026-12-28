// What of an answer lies outside the window is said at its edge, by the name of the nearest. Where along the edge: where it
// covers nothing, or at least no name.

import type { Box, Size, Spot, View } from "../../../canvas/types";
import { meet } from "../../../canvas/camera";
import type { marksAt } from "../../map/edge";

type Side = ReturnType<typeof marksAt>[number]["side"];

/** Px of the screen it takes at most, a line of its words, and the lines a name has there. */
export const CHIP = { w: 190, line: 18, lines: 2, pad: 3 };
/** Px it goes along the edge from try to try, and keeps free around it. */
const STEP = 8;
const AIR = 4;
/** So many cards it covers rather than one name. */
const NAMED = 100;

/** The box of the screen a chip takes that stands at `at` on its side of the window. */
export function chipBox(side: Side, at: Spot, { w, h }: Size): Box {
  const x = side === "left" ? at.x : side === "right" ? at.x - w : at.x - w / 2;
  const y = side === "up" ? at.y : side === "down" ? at.y - h : at.y - h / 2;
  return { x, y, w, h };
}

/** The place nearest to `at` along its edge where a chip lies over nothing, or else over the least. All boxes
 *  are the screen's. */
export function chipAt(side: Side, at: Spot, size: Size, view: View, names: readonly Box[], things: readonly Box[]): Spot {
  const { size: s, insets: i } = view;
  const along = side === "left" || side === "right";
  const [from, to] = along ? [i.top + AIR + size.h / 2, s.h - i.bottom - AIR - size.h / 2] : [i.left + AIR + size.w / 2, s.w - i.right - AIR - size.w / 2];
  const wanted = along ? at.y : at.x;
  const tries = [wanted];
  for (let d = STEP; d <= to - from; d += STEP) tries.push(wanted - d, wanted + d);
  // its ends too, which no step may meet
  tries.push(...[from, to].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted)));
  const spots = tries.filter((p) => p >= from && p <= to).map((p) => (along ? { x: at.x, y: p } : { x: p, y: at.y }));
  let best = { cost: Infinity, at };
  for (const p of spots) {
    const box = chipBox(side, p, size);
    const under = (all: readonly Box[]) => all.filter((b) => meet(b, box, AIR)).length;
    const cost = NAMED * under(names) + under(things);
    if (cost < best.cost) best = { cost, at: p };
    if (!cost) break;
  }
  return best.at;
}
