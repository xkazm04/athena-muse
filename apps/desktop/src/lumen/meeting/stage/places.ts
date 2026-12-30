// Where each form lies on the stage (ADR 0109): with her eyes where the eyes belong, as large as the oval asks for,
// and how she lies on the line while she sleeps. All of it was measured in her picture and tuned by eye, in points of
// that picture. A form that is cut goes with her row here. One who is not here has a rule (lumen/athenas/place.ts), and
// whoever may be either asks lumen/athenas/known.ts.

import type { BuiltInForm, Light, Point, SleepPose } from "../types";
import { OVAL, toPage, type View } from "./camera";
import type { Lying } from "./painter";

export interface PlaceOf {
  /** The point between her eyes, and how far her head leans, in radians: that is where the labels find her. */
  eyes: Point;
  tilt: number;
  /** What lies where eyes belong: the point between them, or another when her whole head asks for it. */
  middle: Point;
  /** So many points are one unit of the stage. */
  size: number;
  /** How much of her light the ground can take by night and at dusk. */
  gain: number;
  /** She brings a circle of her own, and the oval steps back for it. */
  circle?: true;
  /** She stands on the line: where it runs in her picture in each light, and the row that has to stay visible. */
  line?: Readonly<Record<Light, number>> & { top: number };
  sleep: Asleep;
}

/** How she sleeps. `lies`: the point that lies on the line, in the middle of the window. */
export interface Asleep extends Omit<SleepPose, "eyeX" | "eyeY" | "dx" | "dy"> {
  lies?: Point;
}

/** Her eyes are a little lower than the middle of the oval. */
export const EYE_LINE = 2.96;
/** A form on the line is a little to the left of the middle, in points. */
const LEFT = -6;
/** In a wide window she does not get larger than a window this wide would have her. */
const WIDEST = 640;

/** Between two eyes, and how far a line through them leans. */
function eyes([x, y]: Point, [x2, y2]: Point): Pick<PlaceOf, "eyes" | "middle" | "tilt"> {
  const between = [(x + x2) / 2, (y + y2) / 2] as const;
  return { eyes: between, middle: between, tilt: Math.atan2(y - y2, x2 - x) };
}

export const PLACE_OF: Record<BuiltInForm, PlaceOf> = {
  flock: {
    ...eyes([918, 345], [1061, 308]),
    size: 16,
    gain: 1,
    line: { night: 683, dusk: 682, day: 684, top: 24 },
    // the touch runs along the row, and they rise in its order; they are still flying when they fade
    sleep: { stir: 0.9, pause: 1980 },
  },
  breath: {
    ...eyes([384, 677], [581, 652]),
    size: 32,
    gain: 0.88,
    circle: true,
    // the smoke rises from the line
    sleep: { lies: [507, 1086], zoom: 62, cutA: 0.66, cutB: 0.54, stir: 0.3, pause: 1000 },
  },
  narrator: {
    ...eyes([519, 738], [664, 738]),
    size: 43,
    gain: 0.88,
    circle: true,
    // her circle with the line through it is the mark
    sleep: { lies: [566, 610], zoom: 30, cutA: 1.6, cutB: 1.5, stir: 0.37, pause: 1650 },
  },
  stone: {
    eyes: [578, 520],
    middle: [578, 520],
    tilt: 0,
    size: 27,
    gain: 0.9,
    // a statue behind the line; it cracks where the line meets her heart
    sleep: { lies: [606, 1238], zoom: 90, line: 0.6, cutA: 0.512, cutB: 0.488, stir: 0.42, pause: 1700 },
  },
  sky: {
    ...eyes([443, 477], [682, 477]),
    size: 36,
    gain: 0.9,
    // the arc she comes out of is a horizon, with her stars above it
    sleep: { lies: [561, 1200], zoom: 64, cutA: 0.66, cutB: 0.54, stir: 0.3, pause: 1250 },
  },
  glass: {
    ...eyes([284, 641], [538, 629]),
    middle: [450, 650],
    size: 35,
    gain: 0.9,
    // a heap of splinters
    sleep: { lies: [600, 1150], cutA: 0.53, cutB: 0.495, stir: 0.36, pause: 1400 },
  },
  eclipse: {
    ...eyes([243, 641], [452, 612]),
    // the dark disc is in the middle, not the face at its edge
    middle: [530, 652],
    size: 35,
    gain: 0.9,
    circle: true,
    // the dark sun, half risen behind the line
    sleep: { lies: [533, 800], cutA: 0.503, cutB: 0.497, stir: 0.3, pause: 1350 },
  },
  frost: {
    ...eyes([267, 570], [527, 548]),
    size: 40,
    gain: 0.9,
    // one star of frost, its drop on the line
    sleep: { lies: [160, 860], zoom: 40, cutA: 0.66, cutB: 0.54, stir: 0.2, pause: 1000 },
  },
  ink: {
    ...eyes([600, 648], [838, 662]),
    middle: [632, 622],
    size: 35,
    gain: 0.9,
    // the pool, and three spikes that stand on the line
    sleep: { lies: [577, 1245], cutA: 0.66, cutB: 0.54, stir: 0.2, pause: 1000 },
  },
  battoulah: {
    ...eyes([568, 466], [748, 474]),
    // the middle of her head, not of the face she turns to the side
    middle: [522, 480],
    size: 33,
    gain: 0.9,
    // dark cloth, folded, and a gold leaf on it; a touch, and air gets under the folds
    sleep: { lies: [561, 1270], cutA: 0.66, cutB: 0.54, stir: 0.15, pause: 1300 },
  },
  paper: {
    ...eyes([447, 530], [677, 530]),
    size: 36,
    gain: 0.9,
    // nine sheets, one on the other
    sleep: { lies: [561, 1372], cutA: 0.66, cutB: 0.54, stir: 0.2, pause: 1100 },
  },
  constellation: {
    ...eyes([589, 544], [750, 541]),
    // the middle of her ring
    middle: [555, 579],
    size: 32,
    gain: 0.9,
    circle: true,
    // a river of stars along the line; a touch, and some of them rise
    sleep: { lies: [561, 1268], cutA: 0.66, cutB: 0.54, stir: 0.32, pause: 1300 },
  },
  ridge: {
    // she looks at one star, and it is all there is of her eyes
    eyes: [420, 663],
    tilt: 0,
    // the middle of the hills and their sky
    middle: [540, 760],
    size: 36,
    gain: 0.9,
    circle: true,
    // flat land, and the line is its horizon
    sleep: { lies: [561, 1190], cutA: 0.66, cutB: 0.54, stir: 0.3, pause: 1300 },
  },
  first: {
    ...eyes([489, 349], [651, 349]),
    size: 30,
    gain: 0.9,
    // her star; by day a drop with the star inside
    sleep: { lies: [573, 945], cutA: 0.66, cutB: 0.54, stir: 0.3, pause: 1250 },
  },
};

/** How she lies on the line when nothing else is said: a quarter awake after a touch, for a moment. */
const USUAL = { stir: 0.24, pause: 760, line: 1, zoom: 55, cutA: 0.496, cutB: 0.39 } as const;

/** Her pose, and how far the point that lies on the line is from the one that lies where the eyes belong. */
export function asleep({ sleep: { lies, ...own }, middle, size }: PlaceOf): SleepPose & { zoom: number } {
  const pose = { ...USUAL, ...own };
  return lies ? { ...pose, dx: (middle[0] - lies[0]) / size, dy: (lies[1] - middle[1]) / size } : pose;
}

/** Where her picture lies on the page. `string`: the height of the line; `row`: which of her rows runs along it;
 *  `near`: how much larger a form on the line is than the line would have her. */
export function lyingOf(p: PlaceOf, v: View, hx: number, breath: number, string: number, row: number, near = 1): Lying {
  const [x, y] = toPage(v, hx, EYE_LINE + breath * 0.07);
  if (!p.line) {
    const k = v.unit / p.size;
    return [x - p.middle[0] * k, y - p.middle[1] * k, k];
  }
  const k = Math.min(string / (row - p.line.top), v.width / WIDEST) * near;
  return [x - (p.middle[0] + LEFT) * k, string - row * k, k];
}

/** How large a form that stands on the line may be (`near`), so that the highest of her begins this far down the window
 *  and not at its edge. `string`: the height of the line. */
export const nearUnder = (top: number, string: number): number => (string > top ? 1 - top / string : 1);

/** In a round window that is all there is, the cut she has for small sizes fills it: `x`, `y`, radius, in points of
 *  her picture. */
export function lyingThrough([x, y, r]: readonly [number, number, number], { width, height }: View, breath: number): Lying {
  const k = Math.min(width / OVAL.rx, height / OVAL.ry) * (OVAL.rx / 2 / r);
  return [width / 2 - x * k, height / 2 - (y - breath * r * 0.012) * k, k];
}

/** A point of her head, as the labels know it, on the page. */
export function onHer(p: PlaceOf, [ox, oy, k]: Lying, x: number, y: number): Point {
  const [cos, sin] = [Math.cos(p.tilt), Math.sin(p.tilt)];
  const [u, v] = [x * p.size, (y - EYE_LINE) * p.size];
  return [ox + (p.eyes[0] + cos * u - sin * v) * k, oy + (p.eyes[1] - sin * u - cos * v) * k];
}
