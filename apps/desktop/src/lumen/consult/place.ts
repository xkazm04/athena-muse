// Where the others' words stand: beside the whole question, narrower where they must be, so that no answer they speak
// about is covered; at the window's own edge where the question leaves no room at all.

const GAP = 8;
const EDGE = 12;
/** As wide as it likes to be, and as narrow as it still reads. */
const WIDE = 360;
const NARROW = 300;
/** The least room they take beside a question. */
export const BESIDE = NARROW + GAP + EDGE;

export interface Spot {
  left: number;
  inlineSize: number;
  top: number;
}
/** Before it was measured: not seen, and not `visibility`, which would refuse the keyboard it is given as it opens. */
export const UNPLACED = { opacity: 0 };
export type Side = "left" | "right";

const inside = (v: number, most: number) => Math.max(EDGE, Math.min(v, most - EDGE));

/** On that side of the question `of`, and of none of the `others` that hold it too; null where there is no room. `high` is
 *  how high the words are. */
export function besides(of: DOMRect, high: number, side: Side, others: readonly DOMRect[] = []): Spot | null {
  const ends = side === "left" ? Math.max(0, ...others.map((o) => o.right).filter((x) => x <= of.left)) : Math.min(window.innerWidth, ...others.map((o) => o.left).filter((x) => x >= of.right));
  const room = Math.abs(ends - (side === "left" ? of.left : of.right)) - GAP - EDGE;
  if (room < NARROW - 0.5 || (side === "left" ? of.left > window.innerWidth : of.right < 0)) return null;
  const w = Math.min(WIDE, room);
  return { left: side === "left" ? of.left - GAP - w : of.right + GAP, inlineSize: w, top: inside(of.top, window.innerHeight - high) };
}

/** At the window's own edge, under the button. */
export const atEdge = (from: DOMRect, high: number, side: Side): Spot => ({ left: side === "left" ? EDGE : window.innerWidth - WIDE - EDGE, inlineSize: WIDE, top: inside(from.bottom + GAP, window.innerHeight - high) });
