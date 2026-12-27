// Where the labels stand beside her (ADR 0113). Each would like to stand at the height of the part it names. They
// keep out of the strip at the top, out of her words, and out of each other's way, always in the same order from top
// to bottom, so that no wire ever crosses another. Arithmetic only.

import type { Anchor, LabelId, Point } from "../types";

interface Tied {
  /** The point of her it belongs to: beside her in the middle, and when she stands aside for the twin. */
  at: Anchor;
  aside: Anchor;
  /** Which side of her it stands on. Beside the twin everything of hers is on the left. */
  left?: true;
}

export const TIED: Readonly<Record<Exclude<LabelId, "habit">, Tied>> = {
  mind: { at: [-4.4, 11, 6.4], aside: [-4.4, 12.2, 5.6], left: true },
  form: { at: [-6.6, 6.2, 4.5], aside: [-6.9, 5.8, 3.2], left: true },
  hear: { at: [-7.6, 1, 0.4], aside: [-7.6, 0.8, 0.4], left: true },
  twin: { at: [-3.4, -8.7, 2.5], aside: [-3.4, -8.7, 2.5], left: true },
  light: { at: [5.6, 10, 5.6], aside: [-6.2, 7.6, 4.4] },
  voice: { at: [1.6, -3.3, 10.8], aside: [-1.6, -3.5, 10.6] },
  tone: { at: [3.3, -8.7, 2.6], aside: [-3.3, -8.9, 2.6] },
};
/** On the twin: shares of its width and height. */
export const ON_TWIN = { twin: [0.6, 0.1], habit: [0.7, 0.64] } as const satisfies Partial<Record<LabelId, Point>>;

export interface Standing {
  id: LabelId;
  side: "left" | "right";
  /** Its outer edge, and the height of its wire: it stands on it. */
  x: number;
  y: number;
  /** How much room it takes upwards. */
  high: number;
  /** Where its wire ends on her. */
  end: Point;
  /** Neither it nor its wire goes below this. */
  limit: number;
  /** There is nothing for a wire to go to. */
  loose?: boolean;
}

/** Between one label and the wire of the one above it. */
const AIR = 8;

/** One side, from the top. `top`: where the strip at the top of the page ends. Changes the heights it is given. */
export function spread(side: Standing[], top: number): Standing[] {
  side.sort((a, b) => a.y - b.y);
  let least = top;
  for (const s of side) {
    s.y = Math.max(s.y, least + s.high + AIR);
    least = s.y;
  }
  // and from below again: her words are nobody's to cover
  let most = Infinity;
  for (const s of [...side].reverse()) {
    s.y = Math.min(s.y, s.limit, most);
    most = s.y - s.high - AIR;
  }
  return side;
}

/** How far before her a wire leaves the horizontal, at most. */
const BEND = 46;
const STRAIGHT = 1.5;

/** The wire: along under the label, then straight to its place. */
export function wireOf({ side, x, y, end: [ex, ey] }: Standing): string {
  const slope = Math.abs(ey - y);
  if (slope < STRAIGHT) return `M${px(x)} ${px(y)}L${px(ex)} ${px(y)}`;
  const bend = Math.min(slope * 0.8, BEND) * (side === "left" ? 1 : -1);
  return `M${px(x)} ${px(y)}L${px(ex - bend)} ${px(y)}L${px(ex)} ${px(ey)}`;
}
/** The dot at its end. */
export const dotOf = ({ y, end: [ex, ey] }: Standing): Point => [ex, Math.abs(ey - y) < STRAIGHT ? y : ey];

export const px = (v: number): string => String(Math.round(v * 10) / 10);
