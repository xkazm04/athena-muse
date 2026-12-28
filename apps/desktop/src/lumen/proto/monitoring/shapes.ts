// The vessels of Monitoring (ADR NEXT-sp), drawn as the things at Home are: a solid thing turned out of level lines.
// A plan is a jar with a neck, for it is filled again and again. A key is a straight measuring glass: its rim is the
// budget, and without one it has none and goes up into the dark. A model of one's own is a spring on the ground, which
// never empties. Arithmetic only: the paths of the rings, below the level and above it, near side and far side.

import type { UsageWay } from "../../../lib/contract";

export type Shape = "jar" | "glass" | "open" | "spring";
export const shapeOf = (way: UsageWay): Shape => (way.kind === "plan" ? "jar" : way.kind === "local" ? "spring" : way.spent?.budget_usd !== undefined ? "glass" : "open");

/** The room a vessel is drawn in; it stands on the lower edge. */
export const BOX = { w: 120, h: 190 };
const FOOT = 178;
const TOP = 14;
const HIGH = FOOT - TOP;
/** Between two rings. */
const STEP = 4.7;

/** How wide it is at a height, 0 at the foot and 1 at the rim: half of its width. */
const PROFILE: Record<Exclude<Shape, "spring">, readonly (readonly [number, number])[]> = {
  jar: [[0, 25], [0.05, 22], [0.12, 31], [0.4, 53], [0.6, 54], [0.76, 42], [0.88, 23], [0.94, 21], [1, 27]],
  glass: [[0, 36], [0.03, 34], [0.06, 33], [1, 37]],
  open: [[0, 36], [0.03, 34], [0.06, 33], [1, 35]],
};
/** The parts of a height that can hold something: a neck holds little, and the foot is solid. */
const HOLDS: Record<Exclude<Shape, "spring">, readonly [number, number]> = { jar: [0.03, 0.92], glass: [0.04, 0.97], open: [0.04, 0.97] };

export function radiusAt(shape: Exclude<Shape, "spring">, t: number): number {
  const knots = PROFILE[shape];
  const i = Math.max(1, knots.findIndex(([at]) => at >= t));
  const [[a, ra], [b, rb]] = [knots[i - 1]!, knots[i]!];
  const s = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return ra + (rb - ra) * (s * s * (3 - 2 * s));
}

/** One looks down on it a little, the more the lower it is. */
const flat = (t: number) => 0.2 - 0.1 * t;
const n1 = (v: number) => Math.round(v * 10) / 10;
const near = (y: number, rx: number, ry: number) => `M${n1(60 - rx)} ${n1(y)}A${n1(rx)} ${n1(ry)} 0 0 0 ${n1(60 + rx)} ${n1(y)}`;
const far = (y: number, rx: number, ry: number) => `M${n1(60 - rx)} ${n1(y)}A${n1(rx)} ${n1(ry)} 0 0 1 ${n1(60 + rx)} ${n1(y)}`;

export interface Drawn {
  /** The rings below the level, near side and far side; and those above it. */
  full: string;
  fullFar: string;
  bare: string;
  bareFar: string;
  /** The body below the level, to be lit from within. */
  body: string;
  /** The level itself; null where nothing is in it or nothing is known. */
  level: { y: number; rx: number; ry: number } | null;
  /** Its outline on both sides. */
  edge: string;
  /** Marks at tenths of a budget. */
  marks: string;
}

/** The height of a level in the box, for so much that is left. */
export function levelAt(shape: Exclude<Shape, "spring">, left: number): number {
  const [low, high] = HOLDS[shape];
  return FOOT - HIGH * (low + (high - low) * Math.min(1, Math.max(0, left)));
}

export function drawVessel(shape: Shape, left: number | null): Drawn {
  if (shape === "spring") return spring();
  const level = left === null ? null : levelAt(shape, left);
  const at = (y: number) => {
    const t = (FOOT - y) / HIGH;
    const rx = radiusAt(shape, t);
    return { rx, ry: rx * flat(t) };
  };
  const out: Drawn = { full: "", fullFar: "", bare: "", bareFar: "", body: "", level: null, edge: "", marks: "" };
  for (let y = FOOT; y >= TOP - 0.1; y -= STEP) {
    const { rx, ry } = at(y);
    if (level !== null && y >= level) {
      out.full += near(y, rx, ry);
      out.fullFar += far(y, rx, ry);
    } else {
      out.bare += near(y, rx, ry);
      out.bareFar += far(y, rx, ry);
    }
  }
  const side = (from: number, to: number, s: 1 | -1) => {
    let d = "";
    for (let i = 0; i <= 24; i++) {
      const y = from + ((to - from) * i) / 24;
      d += `${i ? "L" : "M"}${n1(60 + s * at(y).rx)} ${n1(y)}`;
    }
    return d;
  };
  out.edge = side(FOOT, TOP, -1) + side(FOOT, TOP, 1);
  if (level !== null && left! > 0) {
    out.level = { y: n1(level), rx: n1(at(level).rx), ry: n1(at(level).ry) };
    out.body = `${side(level, FOOT, -1)}A${n1(at(FOOT).rx)} ${n1(at(FOOT).ry)} 0 0 0 ${n1(60 + at(FOOT).rx)} ${FOOT}${side(FOOT, level, 1).replace(/^M/, "L")}Z`;
  }
  if (shape === "glass")
    for (let i = 1; i < 10; i++) {
      const y = levelAt(shape, i / 10);
      out.marks += `M${n1(60 + at(y).rx + 3)} ${n1(y)}h${i === 5 ? 9 : 5}`;
    }
  return out;
}

/** Rings that go out from where it rises, and the water that rises: always the same, for it does not end. */
function spring(): Drawn {
  let [full, fullFar] = ["", ""];
  for (const rx of [9, 18, 29, 41, 54]) {
    full += near(FOOT - 6, rx, rx * 0.2);
    fullFar += far(FOOT - 6, rx, rx * 0.2);
  }
  for (const [x, h] of [[-7, 34], [-3, 58], [0, 74], [3, 58], [7, 34]] as const) full += `M${60 + x * 0.4} ${FOOT - 6}C${60 + x * 0.6} ${FOOT - h} ${60 + x} ${FOOT - h - 14} ${60 + x * 3.2} ${FOOT - h * 0.72}`;
  return { full, fullFar, bare: "", bareFar: "", body: "", level: null, edge: "", marks: "" };
}

/** The light that flows from the foot of a vessel to the computer that uses it: strands that leave the line side by
 *  side and arrive at one point. */
export function strands(x1: number, y1: number, x2: number, y2: number, n = 5): string[] {
  const mid = (y2 - y1) * 0.52;
  return Array.from({ length: n }, (_, i) => {
    const off = (i - (n - 1) / 2) * 4.6;
    return `M${n1(x1 + off)} ${n1(y1)}C${n1(x1 + off * 0.8)} ${n1(y1 + mid)} ${n1(x2 + off * 0.35)} ${n1(y2 - mid)} ${n1(x2 + off * 0.16)} ${n1(y2)}`;
  });
}
