// The pictures the lines of the ground can rise into (ADR 0113): what she thinks of, bent out of the lines
// themselves. A picture is a height for every point. It is worked out here, a few rows with every picture of the
// screen, so that nothing stands still meanwhile. In each of them one thing waits for its date and is the person's
// own: the sun, what two rings share, the living room, the line under a word.

import type { DrawPoint, PictureOf, ReliefPoint, Sheet } from "../types";
import { drawWord, whenWordComes } from "./relief-word";
import { clamp, smooth } from "./springs";

export interface Relief {
  width: number;
  height: number;
  /** Four numbers for each point, from the lowest row up: how high it stands (1 = half the picture), how much
   *  of it is there, how bright it is, and 1 where it is the person's. */
  points: Float32Array;
  /** Light falls on it from before it (Sheet.before). */
  before: boolean;
}

export type { DrawPoint, ReliefPoint };

export const COLUMNS = 760;
export const ROWS = 460;
export const ASPECT = COLUMNS / ROWS;

const mix = (a: number, b: number, share: number) => a + (b - a) * share;
/** Where a point of the drawing is in the picture, as `Stage.on` takes it: from the left, from the top. */
export const placeIn = (x: number, y: number): readonly [number, number] => [(x / ASPECT + 1) / 2, (1 - y) / 2];

// ---------- two weeks in Japan: a mountain in the mist, its reflection, and a sun that waits for a date ----------

const SHORE = -0.5;
const SUMMIT = 0.66;
const SUN = { x: 1.06, y: 0.56, r: 0.215 };
/** Middle, half length and height of each bank of mist. */
const MIST = [
  [-0.95, -0.22, 0.78, 0.075],
  [0.62, -0.06, 0.6, 0.055],
  [0.95, -0.33, 0.86, 0.075],
  [-0.18, -0.4, 0.78, 0.06],
  [-0.62, 0.02, 0.32, 0.035],
] as const;

/** The mountain at a point: writes its height and brightness, returns how much of it is there. */
function mountain(x: number, y: number, out: ReliefPoint, scale: number): number {
  const v = (y - SHORE) / (SUMMIT - SHORE);
  const half = v <= 0 ? 9 : 0.1 + 0.6 * -Math.log(v * 0.985 + 0.012);
  const top = SUMMIT - 0.014 * Math.exp(-(x * x) / 0.0014) - 0.055 * smooth(0.045, 0.105, Math.abs(x));
  if (y > top || Math.abs(x) >= half) return 0;
  const p = x / half;
  const around = Math.asin(p);
  const fall = Math.sin(Math.min(1, 1 - v) * 3.14 * 0.62) ** 0.8;
  const ribs = Math.cos(around * 15 + 2.2 * Math.sin(v * 5)) * 0.55 + Math.cos(around * 27 + 1.7 + 3 * Math.sin(v * 7)) * 0.3 + Math.cos(around * 47 + v * 9) * 0.15;
  const body = ((Math.sqrt(1 - p * p) * half) / (1 + 1.25 * half)) * 0.6 * mix(0.3, 1, smooth(0, 0.42, v));
  const snowline = 0.585 + 0.075 * Math.sin(around * 8 + 0.6) + 0.05 * Math.sin(around * 19) + 0.03 * Math.sin(around * 41);
  out[0] = (body + ribs * 0.03 * fall * Math.min(1, half * 1.6) * smooth(0.02, 0.3, v)) * scale;
  out[2] = mix(0.95, 1.6, smooth(snowline - 0.018, snowline + 0.018, v));
  return smooth(0, 0.016, Math.min(top - y, (half - Math.abs(x)) * 0.9));
}

const drawJapan: DrawPoint = (x, y, out) => {
  if (y > SHORE) {
    out[1] = mountain(x, y, out, 1) * smooth(0, 0.1, y - SHORE) * (1 - smooth(1.25, 1.62, Math.abs(x)));
    // the lines go on in the mist, only thinner, and nobody sees where it begins
    for (const [mx, my, length, high] of MIST) out[2] *= 1 - 0.8 * (1 - smooth(0.1, 1, Math.hypot((x - mx) / length, (y - my) / high)));
  } else {
    // the water: the mountain once more, upside down and restless
    const there = mountain(x + 0.012 * Math.sin(y * 90), SHORE + (SHORE - y) * 2.1, out, 0.35);
    out[0] = out[0] * 0.5 + 0.008 * Math.sin(y * 95 + 1.4 * Math.sin(x * 3));
    out[2] = mix(0.42, out[2] * 0.55, there);
    out[1] = (0.35 + 0.5 * there) * smooth(-0.99, -0.6, y) * (1 - smooth(0.9, 1.62, Math.abs(x)));
  }
  const q = Math.hypot(x - SUN.x, y - SUN.y) / SUN.r;
  if (q >= 1.02 || out[1] >= 0.2) return;
  out[0] = Math.sqrt(Math.max(0, 1 - q * q)) * SUN.r * 0.35;
  out[1] = 1 - smooth(0.97, 1.02, q);
  out[2] = 1.35;
  out[3] = 1;
};

// ---------- a wedding: two rings, each passing over the other once; what they share waits for a date ----------

const RING = { r: 0.6, thick: 0.105, x: 0.385 };

/** How high a ring stands at a point, and far below everything where it is not. `side`: -1 left, 1 right. */
function ring(x: number, y: number, side: 1 | -1): number {
  const d = Math.abs(Math.hypot(x - side * RING.x, y) - RING.r);
  if (d >= RING.thick) return -9;
  return Math.sqrt(1 - (d / RING.thick) ** 2) * RING.thick * 1.15 + 0.085 * side * (y / RING.r);
}

const drawWedding: DrawPoint = (x, y, out) => {
  const [left, right] = [Math.hypot(x + RING.x, y), Math.hypot(x - RING.x, y)];
  const high = Math.max(ring(x, y, -1), ring(x, y, 1));
  if (high > -8) {
    const d = Math.min(Math.abs(left - RING.r), Math.abs(right - RING.r));
    out[0] = high;
    out[1] = 1 - smooth(RING.thick * 0.9, RING.thick, d);
    out[2] = 1.15;
    return;
  }
  const inside = RING.r - RING.thick - Math.max(left, right);
  if (inside <= 0.02) return;
  out[0] = 0.1 * smooth(0, 0.16, inside);
  out[1] = smooth(0.02, 0.035, inside);
  out[2] = 1.1;
  out[3] = 1;
};

// ---------- a flat: walls that stand up from the page, and one room that lights when it has a date ----------

type Segment = readonly [x0: number, y0: number, x1: number, y1: number];
const FLAT = { left: -1.3, right: 1.3, bottom: -0.74, top: 0.74 };
const WALLS: readonly Segment[] = [
  [FLAT.left, FLAT.bottom, FLAT.right, FLAT.bottom],
  [FLAT.left, FLAT.top, FLAT.right, FLAT.top],
  [FLAT.left, FLAT.bottom, FLAT.left, FLAT.top],
  [FLAT.right, FLAT.bottom, FLAT.right, FLAT.top],
  [-0.3, FLAT.top, -0.3, 0.34],
  [-0.3, 0.06, -0.3, -0.1],
  [FLAT.left, -0.1, -0.78, -0.1],
  [-0.5, -0.1, -0.3, -0.1],
  [-0.3, -0.1, -0.3, -0.3],
  [-0.3, -0.58, -0.3, FLAT.bottom],
  [0.52, FLAT.bottom, 0.52, -0.46],
  [0.52, -0.18, 0.52, -0.06],
  [0.52, -0.06, FLAT.right, -0.06],
];
const WINDOWS: readonly Segment[] = [
  [-1.08, FLAT.top, -0.62, FLAT.top],
  [0.05, FLAT.top, 0.92, FLAT.top],
  [FLAT.left, -0.58, FLAT.left, -0.28],
  [FLAT.right, 0.14, FLAT.right, 0.52],
  [0.74, FLAT.bottom, 1.08, FLAT.bottom],
];
const WALL = 0.036;
/** Middle, half width, half height and corner of what stands in the rooms. */
const THINGS = [
  [-0.98, 0.42, 0.22, 0.26, 0.05],
  [-0.98, 0.6, 0.19, 0.06, 0.04],
  [0.3, 0.5, 0.3, 0.1, 0.05],
  [0.98, 0.4, 0.13, 0.22, 0.05],
  [1.02, -0.5, 0.2, 0.14, 0.04],
  [-1.06, -0.44, 0.14, 0.22, 0.05],
] as const;
/** Hinge of each door, and the quarter it opens into. */
const DOORS = [
  [-0.3, 0.06, 1, 1],
  [-0.78, -0.1, 1, -1],
  [-0.3, -0.58, 1, 1],
  [0.52, -0.18, -1, -1],
] as const;
const DOOR = 0.28;

/** How far a point is from a wall, square at its ends. */
function fromSegment(x: number, y: number, [x0, y0, x1, y1]: Segment): number {
  const [vx, vy] = [x1 - x0, y1 - y0];
  const k = clamp(((x - x0) * vx + (y - y0) * vy) / (vx * vx + vy * vy));
  return Math.max(Math.abs(x - x0 - k * vx), Math.abs(y - y0 - k * vy));
}
function fromBox(x: number, y: number, [bx, by, w, h, r]: (typeof THINGS)[number]): number {
  const [dx, dy] = [Math.abs(x - bx) - w + r, Math.abs(y - by) - h + r];
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}
function onDoor(x: number, y: number, [hx, hy, wx, wy]: (typeof DOORS)[number]): boolean {
  const [dx, dy] = [x - hx, y - hy];
  return dx * wx > -0.005 && dy * wy > -0.005 && Math.abs(Math.hypot(dx, dy) - DOOR) < 0.0075;
}

const drawFlat: DrawPoint = (x, y, out) => {
  const wall = Math.min(...WALLS.map((s) => fromSegment(x, y, s)));
  const window_ = WINDOWS.some((s) => fromSegment(x, y, s) < WALL);
  const up = 1 - smooth(WALL - 0.014, WALL + 0.01, wall);
  out[0] = up * (window_ ? 0.055 : 0.17);
  out[1] = up;
  out[2] = window_ ? 0.9 : 1.6;
  if (up > 0.02 || x <= FLAT.left || x >= FLAT.right || y <= FLAT.bottom || y >= FLAT.top) return;
  const living = x > -0.3 && y > -0.06;
  out[1] = living ? 0.78 : 0.3;
  out[2] = living ? 0.95 : 0.42;
  out[3] = living ? 1 : 0;
  const table = Math.hypot(x - 0.34, y - 0.16) - 0.115;
  const thing = 1 - smooth(-0.02, 0.004, Math.min(table, ...THINGS.map((t) => fromBox(x, y, t))));
  if (thing > 0) {
    out[0] = 0.055 * thing;
    out[1] = mix(out[1], 0.95, thing);
    out[2] = mix(out[2], 0.9, thing);
  }
  if (!DOORS.some((d) => onDoor(x, y, d))) return;
  out[0] = 0.012;
  out[1] = 0.8;
  out[2] = 1.1;
};

// ---------- working one out ----------

/** The pictures that are drawn already. For any other wish it is a word of it. */
export type Drawn = Exclude<PictureOf, "own">;
const DRAWN: Readonly<Record<Drawn, DrawPoint>> = { japan: drawJapan, wedding: drawWedding, flat: drawFlat };
export const pointOf = (of: Drawn): DrawPoint => DRAWN[of];
export const DRAWINGS = Object.keys(DRAWN) as Drawn[];

/** The picture of a wish. `word`: what stands up out of the lines when it has none of its own. */
export const sheetOf = (of: PictureOf, word: string): Sheet =>
  of === "own" ? { key: `own ${word}`, draw: () => drawWord(word), when: (again) => whenWordComes(word, again) } : { key: of, draw: () => DRAWN[of] };

interface Work {
  draw: DrawPoint;
  columns: number;
  rows: number;
  points: Float32Array;
  row: number;
  before: boolean;
}

/** Works out the picture that was asked for last. */
export class Reliefs {
  private asked = "";
  private work: Work | null = null;

  ask({ key, draw, columns = COLUMNS, rows = ROWS, before = false, when }: Sheet): void {
    if (key === this.asked) return;
    this.asked = key;
    const begin = () => {
      if (this.asked === key) this.work = { draw: draw(), columns, rows, points: new Float32Array(columns * rows * 4), row: 0, before };
    };
    begin();
    when?.(begin);
  }

  /** Goes on for about so many ms. The picture, once, when it is done. */
  move(ms: number): Relief | null {
    const { work } = this;
    if (!work) return null;
    const until = performance.now() + ms;
    while (work.row < work.rows && performance.now() < until) drawRow(work, work.row++);
    if (work.row < work.rows) return null;
    this.work = null;
    return { width: work.columns, height: work.rows, points: work.points, before: work.before };
  }

  get busy(): boolean {
    return this.work !== null;
  }

  /** The card lost it: it is worked out again. */
  again(): void {
    this.asked = "";
  }
}

function drawRow({ draw, columns, rows, points }: Work, row: number): void {
  const out: ReliefPoint = [0, 0, 0, 0];
  const y = ((row + 0.5) / rows) * 2 - 1;
  const aspect = columns / rows;
  for (let column = 0; column < columns; column++) {
    out[0] = out[1] = out[2] = out[3] = 0;
    draw((((column + 0.5) / columns) * 2 - 1) * aspect, y, out, column, row);
    points.set(out, (row * columns + column) * 4);
  }
}
