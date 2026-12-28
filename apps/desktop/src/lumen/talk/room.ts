// How a talk fits where it is put. It measures its own place and never the window: the whole of it, one half beside a
// page that grows, or a panel of 372 px.

import { idsOf, type Step } from "./steps";
import type { Room } from "./view";

/** Under this width cards lie one under the other; under the next one there are two in a row. */
const SLIM = 560;
const HALF = 900;
/** The design's own size: the first meeting's (meeting/talk/places.ts). */
const DESIGN = { w: 1240, h: 790 };

const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

/** Where the line lies, as a share of the height: higher the more hangs from it. */
function lineOf(as: Room["as"], step: Step | null): number {
  if (!step) return 0.5;
  const kind = step.answer;
  const many = idsOf(kind).length;
  if (kind.as === "day") return as === "wide" ? 0.36 : 0.3;
  if (as === "slim") return many > 4 ? 0.26 : many > 2 ? 0.32 : 0.38;
  if (as === "half") return many > 4 ? 0.32 : many > 2 ? 0.36 : 0.42;
  return many > 4 ? 0.38 : 0.46;
}

export function roomOf(w: number, h: number, step: Step | null): Room {
  const as = w < SLIM ? "slim" : w < HALF ? "half" : "wide";
  const z = as === "wide" ? clamp(Math.min(h / DESIGN.h, w / DESIGN.w), 0.92, 1.7) : clamp(h / DESIGN.h, 0.92, 1.1);
  return { w, h, as, z, line: Math.round(h * lineOf(as, step)) };
}
