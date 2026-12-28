// The emblem of a project (ADR NEXT-sp): a flower, engraved in fine lines as the pictures at Home are. It is drawn from
// the project itself: one petal for each step of its road, open where the step is done, opening where it is now, and
// only an outline where it is ahead. Which flower it is comes from the project's own id, so it is always the same one. A
// project whose road nobody knows is a bud. What waits for the person is the light in its heart.

import type { ReadingStep } from "../../../lib/contract";

/** A road with more steps than this has its petals for the ones nearest to now. */
const PETALS_MOST = 9;
/** As far as a petal goes, of the half of the picture; the ring of the steps is outside of it. */
const LONG = { done: 0.82, now: 0.62, ahead: 0.78 } as const;
export const RING = 0.94;

/** What tells one flower from another. */
export interface Kind {
  /** Where along it a petal is widest, how full it is, how far its tip bends, and how wide it is. */
  widest: number;
  full: number;
  bend: number;
  wide: number;
  /** How many lines run along a petal, how many rows of smaller ones stand inside, and how its heart is made. */
  lines: number;
  rows: number;
  heart: "threads" | "seeds" | "rings";
  turn: number;
}

/** Numbers from 0 to 1 that are always the same ones for an id. */
function numbersOf(id: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const HEARTS = ["threads", "seeds", "rings"] as const;
export function kindOf(id: string): Kind {
  const next = numbersOf(id);
  const between = (a: number, b: number) => a + (b - a) * next();
  return {
    widest: between(0.42, 0.72),
    full: between(0.62, 1.35),
    bend: between(-0.3, 0.3),
    wide: between(0.82, 1.12),
    lines: 2 * Math.round(between(3.6, 6.4)) + 1,
    rows: Math.floor(between(0, 2.99)),
    heart: HEARTS[Math.floor(between(0, 2.99))]!,
    turn: between(-0.1, 0.1),
  };
}

/** The steps that have a petal. */
export function petalsOf(steps: readonly ReadingStep[]): readonly ReadingStep[] {
  if (steps.length <= PETALS_MOST) return steps;
  const now = steps.findIndex((s) => s.state === "now");
  const from = Math.max(0, Math.min(steps.length - PETALS_MOST, (now < 0 ? steps.length : now) - Math.floor(PETALS_MOST / 2)));
  return steps.slice(from, from + PETALS_MOST);
}

export interface Petal {
  state: ReadingStep["state"];
  /** Its direction from the top, clockwise, in radians; where it begins and ends, and half of its width. */
  at: number;
  from: number;
  long: number;
  half: number;
  /** 0 for the outer row; the rows further in lie over it. */
  row: number;
}

/** All the petals, the lowest first. */
export function petals(kind: Kind, steps: readonly ReadingStep[]): Petal[] {
  const shown = petalsOf(steps);
  const n = shown.length;
  if (!n)
    // closed: three that lie over each other
    return [-0.2, 0.2, 0].map((at, row) => ({ state: "ahead", at, from: 0.02, long: 0.66 - 0.05 * (2 - row), half: 0.17, row }));
  const each = (2 * Math.PI) / n;
  // three petals are broad, nine are slender: they touch and leave air between them
  const half = Math.min(0.36, 0.52 * Math.sin(Math.PI / Math.max(n, 3))) * kind.wide;
  const outer = shown.map((s, i) => ({ state: s.state, at: i * each + kind.turn, from: 0.08, long: LONG[s.state], half: half * (s.state === "now" ? 0.72 : 1), row: 0 }));
  const inner = Array.from({ length: kind.rows }, (_, k) =>
    outer.filter((p) => p.state === "done").map((p) => ({ ...p, at: p.at + (k ? 0 : each / 2), long: p.long * (k ? 0.42 : 0.6), half: p.half * (k ? 0.42 : 0.62), row: k + 1 })),
  ).flat();
  return [...outer.filter((p) => p.state === "ahead"), ...outer.filter((p) => p.state !== "ahead"), ...inner];
}

/** Half of the width at a place along a petal, of its widest. */
export function wideAt(k: number, { widest, full }: Pick<Kind, "widest" | "full">): number {
  if (k <= 0 || k >= 1) return 0;
  return Math.sin(Math.PI * k ** (Math.log(0.5) / Math.log(widest))) ** full;
}

/** A point of a petal: `k` from its foot (0) to its tip (1), `side` from one edge (-1) to the other (1). x to the right,
 *  y down, 1 is the half of the picture. */
export function pointOf(petal: Petal, kind: Kind, k: number, side: number): [x: number, y: number] {
  const far = petal.from + (petal.long - petal.from) * k;
  const across = side * petal.half * wideAt(k, kind);
  const at = petal.at + kind.bend * k * k * 0.5;
  const [s, c] = [Math.sin(at), Math.cos(at)];
  return [far * s + across * c, -far * c + across * s];
}
