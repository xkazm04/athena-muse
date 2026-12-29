// Where somebody stands who was not tuned by eye (ADR 0192): her place on the stage, how she lies on the line, and
// what the small round window in the corner shows of her, all out of `places` in her manifest. One rule for everybody.
// It was read off the eleven, whose numbers were found by eye (meeting/stage/places.ts, and `sign` in their own
// scripts), and place.test.ts says how near it comes to them.

import type { AthenaPlaces } from "../../lib/contract";
import type { PlaceOf } from "../meeting/stage/places";
import type { Point } from "../meeting/types";

/** The middle and half the width of what a small round window shows, in points of her picture. */
export type Frame = readonly [x: number, y: number, half: number];

/** From the line of her eyes to her chin: the one length every face has, whatever is around it. Everything else is
 *  counted in it. The numbers are what stands in the middle of the eleven. */
const SIZE = 0.113;
const HALF = 1.3;
const LOWER = 0.05;
/** How much of her light the ground can take: what most of the eleven have. */
const GAIN = 0.9;

const point = (p: readonly number[]): Point => [p[0]!, p[1]!];
const between = ([a, b]: Point, [c, d]: Point): Point => [(a + c) / 2, (b + d) / 2];

/** What the rule needs to know of a face. */
export interface Face {
  /** Her two eyes, the left one of the picture first, and her chin. */
  eyes: readonly [Point, Point];
  chin: Point;
}
export const faceOf = ({ eyes: [a, b], chin }: AthenaPlaces): Face => ({ eyes: [point(a!.iris), point(b!.iris)], chin: point(chin) });

export const measureOf = ({ eyes, chin }: Face): number => chin[1] - between(...eyes)[1];

/** A head is so many times as high as the way from its eyes to its chin, and that way at least so much shorter or longer
 *  than the one from eye to eye. A muzzle is longer, and a head that looks up or down shows less of itself. */
const HEAD = 2.3;
const APART = 0.72;
const apart = ({ eyes: [[left], [right]] }: Face): number => right - left;

/** The same measure, taken from her whole head: however long her face is, she stands as large as everybody else. */
export const headOf = (places: AthenaPlaces): number => {
  const face = faceOf(places);
  return Math.max((face.chin[1] - places.crown[1]!) / HEAD, apart(face) / APART);
};

/** The size the renderer has for her (public/athenas/matter/measures.js): her face, unless it is shortened. */
const WIDE = 1.15;
const sizeOf = (face: Face): number => Math.max(measureOf(face), apart(face) * WIDE);

/** What lies on the line is seen down to a little below it: the usual fade ends above it, for heads that stand there. */
const SEEN = { cutA: 0.66, cutB: 0.54 } as const;

/** `lies`: what of her lies on the line while she sleeps. Without it she stands there with her eyes shut. */
export function placeOfFace(face: Face, lies?: Point): PlaceOf {
  const [[x, y], [x2, y2]] = face.eyes;
  const eyes = between(...face.eyes);
  return { eyes, middle: eyes, tilt: Math.atan2(y - y2, x2 - x), size: SIZE * measureOf(face), gain: GAIN, sleep: lies ? { lies, ...SEEN } : {} };
}

export function frameOfFace(face: Face, measure = measureOf(face)): Frame {
  const [x, y] = between(...face.eyes);
  // a head that is turned has its chin beside the middle of its eyes, and its middle between the two
  return [(x + face.chin[0]) / 2, y + LOWER * measure, HALF * measure];
}

/** Asleep she is a small heap on the ground, a little below her heart: that ground is the line. See `bed` in
 *  public/athenas/matter/sparks.js. */
const GROUND = 0.48;

export const placeOf = (places: AthenaPlaces): PlaceOf => {
  const face = faceOf(places);
  return { ...placeOfFace(face, [places.heart[0]!, places.heart[1]! + GROUND * sizeOf(face)]), size: SIZE * headOf(places) };
};
/** Her whole head, as large as everybody else's. A head with ears or a muzzle has its eyes far above its middle, and then
 *  it is the middle that counts. */
export const frameOf = (places: AthenaPlaces): Frame => {
  const [x, y, half] = frameOfFace(faceOf(places), headOf(places));
  return [x, Math.max(y, (places.crown[1]! + places.chin[1]!) / 2), half];
};
