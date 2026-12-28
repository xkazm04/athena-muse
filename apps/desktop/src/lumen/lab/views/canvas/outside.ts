// What of an answer lies outside the window is said at its edge, by the name of the nearest. Where along the edge: where it
// covers nothing, or at least no name.

import type { Box, Size, Spot, View } from "../../../canvas/types";
import { meet } from "../../../canvas/camera";
import type { marksAt } from "../../map/edge";

type Side = ReturnType<typeof marksAt>[number]["side"];

/** Px of the screen it takes at most, a line of its words, and the lines a name has there. */
export const CHIP = { w: 190, line: 18, lines: 2, pad: 8 };
/** Px it goes along the edge from try to try, and keeps free around it. */
const STEP = 8;
const AIR = 4;

/** The box of the screen a chip takes that stands at `at` on its side of the window. */
export function chipBox(side: Side, at: Spot, { w, h }: Size): Box {
  const x = side === "left" ? at.x : side === "right" ? at.x - w : at.x - w / 2;
  const y = side === "up" ? at.y : side === "down" ? at.y - h : at.y - h / 2;
  return { x, y, w, h };
}

/** The place nearest to `at` along its edge where a chip lies over nothing; else over no name; else `at` itself. All boxes
 *  are the screen's. */
export function chipAt(side: Side, at: Spot, size: Size, view: View, names: readonly Box[], things: readonly Box[]): Spot {
  const { size: s, insets: i } = view;
  const along = side === "left" || side === "right";
  const [from, to] = along ? [i.top + AIR + size.h / 2, s.h - i.bottom - AIR - size.h / 2] : [i.left + AIR + size.w / 2, s.w - i.right - AIR - size.w / 2];
  const wanted = along ? at.y : at.x;
  const tries = [wanted];
  for (let d = STEP; d <= to - from; d += STEP) tries.push(wanted - d, wanted + d);
  const spots = tries.filter((p) => p >= from && p <= to).map((p) => (along ? { x: at.x, y: p } : { x: p, y: at.y }));
  const clear = (all: readonly Box[]) => spots.find((p) => !all.some((b) => meet(b, chipBox(side, p, size), AIR)));
  return clear([...names, ...things]) ?? clear(names) ?? at;
}
