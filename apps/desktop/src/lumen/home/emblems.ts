// The picture that rises beside her for the thing that waits (ADR 0117): one for every kind, so what is asked of the
// person can be seen before it is read. They are drawn like the pictures of the first meeting: a height for every
// point, out of the lines of the ground. In each of them one part is the person's, and amber.

import { FACE, whenFaceComes } from "../meeting/stage/faces";
import { clamp, smooth } from "../meeting/stage/springs";
import type { DrawPoint, ReliefPoint, Sheet } from "../meeting/types";
import type { Thing } from "./model";

/** One for each kind of thing, and one for none. */
export type Emblem = Thing["kind"] | "calm";

const mix = (a: number, b: number, share: number) => a + (b - a) * share;
/** 1 inside of an edge, 0 outside of it. */
const within = (d: number, soft = 0.011) => 1 - smooth(-soft, soft, d);

/** How far a point is from a box with round corners; below 0 inside of it. */
function box(x: number, y: number, w: number, h: number, r: number): number {
  const [dx, dy] = [Math.abs(x) - w + r, Math.abs(y) - h + r];
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}
function segment(x: number, y: number, x0: number, y0: number, x1: number, y1: number): number {
  const [vx, vy] = [x1 - x0, y1 - y0];
  const k = clamp(((x - x0) * vx + (y - y0) * vy) / (vx * vx + vy * vy));
  return Math.hypot(x - x0 - k * vx, y - y0 - k * vy);
}
type Way = readonly (readonly [x: number, y: number])[];
/** How far a point is from a long stroke, and 9 where that is more than `reach`. Only the pieces near the point's own
 *  column are measured: a name has two hundred of them, and a picture 350,000 points. */
export function strokeOf(points: Way, reach: number): (x: number, y: number) => number {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [left, low, high] = [Math.min(...xs) - 2 * reach, Math.min(...ys) - reach, Math.max(...ys) + reach];
  const columns: (readonly [number, number, number, number])[][] = [];
  const column = (x: number) => Math.floor((x - left) / reach);
  for (let i = 1; i < points.length; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!];
    for (let c = column(Math.min(x0, x1) - reach); c <= column(Math.max(x0, x1) + reach); c++) (columns[c] ??= []).push([x0, y0, x1, y1]);
  }
  return (x, y) => {
    let d = reach;
    if (y > low && y < high) for (const [x0, y0, x1, y1] of columns[column(x)] ?? []) d = Math.min(d, segment(x, y, x0, y0, x1, y1));
    return d < reach ? d : 9;
  };
}
function way(x: number, y: number, points: Way): number {
  let d = 9;
  for (let i = 1; i < points.length; i++) d = Math.min(d, segment(x, y, points[i - 1]![0], points[i - 1]![1], points[i]![0], points[i]![1]));
  return d;
}
/** The same picture, turned a little: nothing on a table lies quite straight. */
const turned = (by: number, draw: DrawPoint): DrawPoint => {
  const [c, s] = [Math.cos(by), Math.sin(by)];
  return (x, y, out, column, row) => draw(x * c + y * s, y * c - x * s, out, column, row);
};
const put = (out: ReliefPoint, height: number, there: number, bright: number, yours = 0) => {
  out[0] = height;
  out[1] = there;
  out[2] = bright;
  out[3] = yours;
};

// ---------- to send: a letter, closed, and the seal is the person's ----------

const LETTER = { w: 1.06, h: 0.68 };
const SEAL = { x: 0, y: -0.05, r: 0.2 };

const drawLetter = turned(0.07, (x, y, out) => {
  const d = box(x, y, LETTER.w, LETTER.h, 0.05);
  if (d > 0.02) return;
  const slope = (LETTER.h - SEAL.y) / LETTER.w;
  // the flap comes down from both upper corners to the middle, the two lower folds come up to it
  const flap = y - (SEAL.y + Math.abs(x) * slope);
  const fold = SEAL.y - 0.02 - Math.abs(x) * 0.6 - y;
  const [onFlap, onFold] = [smooth(-0.012, 0.004, flap), smooth(-0.004, 0.012, fold)];
  const rise = smooth(0, 0.05, -d);
  const sag = 0.05 * Math.cos((x / LETTER.w) * 1.4) * Math.cos((y / LETTER.h) * 1.3);
  // the lower folds are pressed flat: a line where the lines are broken, and no step between them
  const crease = within(Math.abs(fold) - 0.006, 0.006) * (1 - onFlap);
  put(out, rise * (0.1 + sag + 0.055 * onFlap + 0.03 * smooth(0, 0.3, fold)), within(d) * (1 - crease), mix(mix(0.62, 1, onFlap), 0.8, onFold * (1 - onFlap)) + 0.75 * within(Math.abs(flap) - 0.012, 0.008));
  const [sx, sy] = [x - SEAL.x, y - SEAL.y];
  const round = Math.atan2(sy, sx);
  const edge = SEAL.r * (1 + 0.055 * Math.sin(round * 3 + 0.8) + 0.035 * Math.sin(round * 7) + 0.02 * Math.sin(round * 11 + 2));
  const q = Math.hypot(sx, sy) - edge;
  if (q > 0.01) return;
  // pressed in: her mark, a ring and the line through it
  const pressed = Math.max(within(Math.abs(Math.hypot(sx, sy * 0.88) - 0.105) - 0.011, 0.009), within(Math.abs(sy) - 0.01, 0.008) * within(Math.abs(sx) - 0.105));
  put(out, 0.2 + 0.075 * Math.sqrt(clamp(-q / 0.055)) - 0.045 * within(Math.hypot(sx, sy) - 0.145, 0.012) - 0.035 * pressed, 1, 1.15 + 0.5 * pressed, 1);
});

// ---------- to sign: a page, and the signature on it ----------

const PAGE = { w: 0.74, h: 0.95 };
/** How high a row stands, and from where to where it runs. One line of the ground is about 0.043 high. */
const ROWS = [
  [0.72, -0.56, -0.02, 0.05],
  [0.46, -0.56, 0.54, 0.02],
  [0.33, -0.56, 0.46, 0.02],
  [0.2, -0.56, 0.56, 0.02],
  [0.07, -0.56, 0.12, 0.02],
] as const;
/** One stroke of a pen: a large first letter, the rest of the name in smaller and smaller waves, and a line back under it. */
const PEN = 0.031;
const signed = (() => {
  const points: [number, number][] = [];
  const spline = (at: readonly (readonly [number, number])[]) => {
    for (let i = 1; i < at.length - 2; i++) {
      const [a, b, c, d] = [at[i - 1]!, at[i]!, at[i + 1]!, at[i + 2]!];
      for (let j = 0; j < 14; j++) {
        const k = j / 14;
        const go = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k * k * k);
        points.push([go(0), go(1)]);
      }
    }
  };
  spline([[-0.6, -0.7], [-0.52, -0.62], [-0.33, -0.2], [-0.24, -0.16], [-0.24, -0.34], [-0.3, -0.62], [-0.24, -0.66], [-0.1, -0.44], [-0.03, -0.4], [-0.03, -0.56], [0.05, -0.6], [0.14, -0.44], [0.19, -0.44], [0.2, -0.57], [0.3, -0.58], [0.42, -0.48], [0.6, -0.44], [0.66, -0.42]]);
  return strokeOf(points, PEN + 0.01);
})();

const drawPage = turned(-0.06, (x, y, out) => {
  const d = box(x, y, PAGE.w, PAGE.h, 0.02);
  if (d > 0.02) return;
  // the lower corner lifts off the table
  const lift = smooth(1.15, 2, (x + PAGE.w) / (2 * PAGE.w) + (PAGE.h - y) / (2 * PAGE.h));
  let bright = 0.42 + 0.5 * lift;
  for (const [at, from, to, thick] of ROWS) {
    // words, not a rule: now and then there is a space
    const gap = smooth(0.1, 0.24, Math.abs(Math.sin(x * 11 + at * 40 + Math.sin(x * 5 + at * 9) * 1.4)));
    bright += 1.25 * within(Math.abs(y - at) - thick, 0.006) * within(Math.max(from - x, x - to), 0.01) * (thick > 0.03 ? 1 : gap);
  }
  const edge = within(Math.abs(d + 0.012) - 0.012, 0.01);
  put(out, (0.06 + 0.02 * Math.sin(x * 2.6 + 0.6) + 0.3 * lift ** 2) * smooth(0, 0.03, -d), within(d), bright + 0.55 * edge);
  const pen = signed(x, y) - PEN;
  if (pen < 0.008) put(out, out[0] + 0.03 + 0.055 * Math.sqrt(1 - (1 - clamp(-pen / PEN)) ** 2), 1, 1.55, 1);
});

// ---------- did it happen? a door ajar, and the light behind it ----------

const DOOR = { w: 0.44, top: 0.86, foot: -0.66, ajar: 0.17 };

const drawDoor: DrawPoint = (x, y, out) => {
  const middle = (DOOR.top + DOOR.foot) / 2;
  const half = (DOOR.top - DOOR.foot) / 2;
  const hole = box(x, y - middle, DOOR.w, half, 0.01);
  const frame = box(x, y - middle - 0.035, DOOR.w + 0.1, half + 0.065, 0.015);
  if (y >= DOOR.foot && hole > 0) {
    if (frame < 0.01) put(out, 0.17 * smooth(0, 0.03, -frame) * smooth(0, 0.02, hole + 0.012), within(frame), 1.1);
    // the wall it stands in
    else put(out, 0, 0.32 * (1 - smooth(0.7, 1.5, Math.hypot(x, y * 0.8))), 0.42);
  } else if (y >= DOOR.foot) {
    // the leaf stands open towards us: its free side is higher and further down
    const free = DOOR.w - 2 * DOOR.w * DOOR.ajar * 1.7;
    const k = (x + DOOR.w) / (free + DOOR.w);
    const low = DOOR.foot - 0.1 * k;
    if (k <= 1 && y > low) {
      const panel = Math.min(box(k - 0.5, (y - 0.42) / 1.1, 0.3, 0.24, 0.02), box(k - 0.5, (y + 0.28) / 1.1, 0.3, 0.24, 0.02));
      const knob = Math.hypot((k - 0.88) * 0.8, y - 0.04) - 0.035;
      put(out, 0.05 + 0.26 * k - 0.02 * within(Math.abs(panel) - 0.012, 0.008) + 0.09 * Math.sqrt(clamp(-knob / 0.035)), 1, 0.62 + 0.3 * k + 0.6 * within(Math.abs(panel) - 0.012, 0.008) + 0.6 * within(knob));
    } else put(out, 0.02, 1, 1.75, 1);
  }
  if (y < DOOR.foot) {
    // and falls out on the floor
    const k = (DOOR.foot - y) / 0.36;
    const free = DOOR.w - 2 * DOOR.w * DOOR.ajar * 1.7;
    const [from, to] = [mix(free, -0.08, k), mix(DOOR.w, 1.12, k)];
    const light = smooth(0, 0.05, x - from) * smooth(0, 0.05, to - x) * (1 - smooth(0.35, 1, k));
    if (light > 0.02) put(out, 0.01, light, 1.5 * light, 1);
    else put(out, 0, 0.3 * (1 - smooth(0.6, 1.4, Math.hypot(x, y))), 0.4);
  }
};

// ---------- a question: its sign, and the point is the person's to make ----------

function drawQuestion(sign: string): DrawPoint {
  const [columns, rows] = [506, 460];
  const canvas = document.createElement("canvas");
  canvas.width = columns;
  canvas.height = rows;
  const x = canvas.getContext("2d", { willReadFrequently: true });
  const letters = new Float32Array(columns * rows);
  if (x) {
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.textBaseline = "alphabetic";
    x.font = `640 470px ${FACE}`;
    const m = x.measureText(sign);
    x.fillText(sign, columns / 2, rows / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    const seen = x.getImageData(0, 0, columns, rows).data;
    for (let i = 0; i < letters.length; i++) letters[i] = seen[i * 4 + 3]! / 255;
  }
  // how far inside a letter a point is, in two passes over the picture
  const deep = depth(letters, columns, rows);
  // the point under the sign is what stands lowest and alone
  let gap = rows;
  for (let j = rows - 1, met = false; j >= 0; j--) {
    let any = false;
    for (let i = 0; i < columns; i++) any ||= letters[j * columns + i]! > 0.5;
    if (any) met = true;
    else if (met) {
      gap = j;
      break;
    }
  }
  return (px, py, out) => {
    const i = Math.round((px / 1.1 + 1) * 0.5 * columns - 0.5);
    const j = Math.round((1 - py) * 0.5 * rows - 0.5);
    if (i < 0 || i >= columns || j < 0 || j >= rows) return;
    const at = j * columns + i;
    const d = deep[at]!;
    if (d <= 0) return;
    const yours = j > gap;
    put(out, 0.26 * Math.sqrt(1 - (1 - Math.min(1, d / (yours ? 40 : 34))) ** 2), smooth(0, 1.6, d), yours ? 1.5 : 1.15, yours ? 1 : 0);
  };
}
function depth(on: Float32Array, columns: number, rows: number): Float32Array {
  const d = new Float32Array(on.length);
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= columns || j >= rows ? 0 : d[j * columns + i]!);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) if (on[j * columns + i]! > 0.5) d[j * columns + i] = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + 1.414, at(i + 1, j - 1) + 1.414);
  for (let j = rows - 1; j >= 0; j--)
    for (let i = columns - 1; i >= 0; i--) {
      const k = j * columns + i;
      if (d[k]) d[k] = Math.min(d[k]!, at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + 1.414, at(i - 1, j + 1) + 1.414);
    }
  return d;
}

// ---------- overdue: an hourglass, and all of the sand is below ----------

const GLASS = { high: 0.72, wide: 0.5, neck: 0.035 };
const glassAt = (y: number) => {
  const k = clamp(Math.abs(y) / GLASS.high);
  return GLASS.neck + (GLASS.wide - GLASS.neck) * Math.sin(Math.min(1, k * 1.18) * 1.5708) ** 1.5 * (1 - 0.1 * smooth(0.82, 1, k));
};

const drawHourglass = turned(0.05, (x, y, out) => {
  const cap = box(x, Math.abs(y) - 0.82, 0.64, 0.085, 0.06);
  if (cap < 0.01) return put(out, 0.2 * Math.sqrt(1 - (1 - clamp(-cap / 0.08)) ** 2) + 0.03, within(cap), 1.2);
  const post = Math.abs(Math.abs(x) - 0.565) - 0.028;
  if (Math.abs(y) < 0.76 && post < 0.006) return put(out, 0.13 * Math.sqrt(1 - clamp(1 + post / 0.028) ** 2) + 0.05, within(post, 0.006), 1);
  const half = glassAt(y);
  if (Math.abs(y) > GLASS.high + 0.02 || Math.abs(x) > half) return;
  const p = x / half;
  const round = Math.sqrt(1 - p * p) * half * 0.55;
  // the sand lies in a heap; above it the glass is empty but for its shine
  const heap = -0.2 - 0.3 * Math.abs(x) ** 1.25;
  const shine = within(Math.abs(p + 0.62) - 0.05, 0.04) * smooth(0.12, 0.3, Math.abs(y));
  const rim = smooth(0.86, 0.985, Math.abs(p));
  if (y < heap) put(out, round * 0.92, 1, 1.15 + 0.12 * Math.sin(x * 60 + y * 41) + 0.5 * within(Math.abs(y - heap) - 0.01, 0.01), 1);
  else if (Math.abs(x) < 0.008 && y < 0.1) put(out, 0.05, 1, 1.7, 1);
  else put(out, round * 0.6, 0.3 + 0.7 * Math.max(rim, shine), 0.5 + 0.9 * Math.max(rim, shine));
});

// ---------- she cannot go on: the key is the person's ----------

const drawKey = turned(0.3, (x, y, out) => {
  const bow = Math.hypot((x + 0.86) * 0.94, y) - 0.33;
  const ring = Math.abs(bow) - 0.088;
  const collar = Math.min(box(x + 0.4, y, 0.035, 0.115, 0.03), box(x + 0.27, y, 0.022, 0.09, 0.02));
  const shaft = box(x - 0.37, y, 0.8, 0.052, 0.05);
  const teeth = Math.min(box(x - 0.98, y + 0.14, 0.075, 0.13, 0.015), box(x - 0.77, y + 0.115, 0.055, 0.105, 0.015), box(x - 0.6, y + 0.095, 0.04, 0.085, 0.012));
  const cut = box(x - 0.98, y + 0.2, 0.02, 0.08, 0.005);
  const tube = (d: number, thick: number) => Math.sqrt(1 - (1 - clamp(-d / thick)) ** 2) * thick;
  if (ring < 0.008) return put(out, tube(ring, 0.088) * 1.9 + 0.02, within(ring), 1.35, 1);
  if (collar < 0.008) return put(out, tube(collar, 0.035) * 1.6 + 0.12, within(collar), 1.35);
  if (shaft < 0.008) return put(out, tube(shaft, 0.052) * 1.9 + 0.03, within(shaft), 1);
  if (teeth < 0.008) put(out, 0.09 * smooth(0, 0.02, -teeth) - 0.07 * within(cut, 0.006), within(teeth), 0.95 + 0.4 * within(Math.abs(teeth) - 0.008, 0.008));
});

// ---------- it did not work: a ball that broke, and there is light in the crack ----------

const CRACK: Way = [[0.1, 1], [0.02, 0.72], [0.16, 0.52], [-0.06, 0.3], [0.1, 0.1], [-0.1, -0.12], [0.05, -0.34], [-0.07, -0.56], [0, -0.78], [0, -1]];
const FINE: readonly Way[] = [
  [[-0.06, 0.3], [-0.24, 0.24], [-0.33, 0.33], [-0.5, 0.26]],
  [[0.05, -0.34], [0.22, -0.38], [0.3, -0.3], [0.44, -0.36]],
];
const BALL = 0.76;

const drawBroken: DrawPoint = (x, y, out) => {
  // it opens from above: the halves lean away from each other
  const open = 0.1 * smooth(-0.95, 0.85, y);
  let middle = 0;
  for (let i = 1; i < CRACK.length; i++) {
    const [[x0, y0], [x1, y1]] = [CRACK[i - 1]!, CRACK[i]!];
    if (y <= y0 && y > y1) middle = x0 + ((x1 - x0) * (y0 - y)) / (y0 - y1);
  }
  const from = Math.abs(x - middle) - open - 0.012;
  if (from < 0) return put(out, 0.02, within(Math.hypot(x, y + 0.02) - BALL * 0.985), 1.75, 1);
  const side = x > middle ? 1 : -1;
  const [dx, dy] = [x - side * open * 1.15, y + (side > 0 ? 0.035 : 0)];
  const q = Math.hypot(dx, dy) / BALL;
  if (q > 1.01) return;
  const fine = Math.min(...FINE.map((f) => way(x, y, f)));
  const lip = within(from - 0.018, 0.012);
  put(out, Math.sqrt(Math.max(0, 1 - q * q)) * 0.4 * smooth(-0.02, 0.05, from) + 0.02, within((q - 1) * BALL) * (1 - 0.85 * within(fine - 0.006, 0.007)), 0.95 + 0.7 * lip);
};

// ---------- she found something: a shell, open, and what lies in it ----------

const drawShell: DrawPoint = (x, y, out) => {
  const pearl = Math.hypot(x, y + 0.42) - 0.2;
  if (pearl < 0.004) {
    const q = clamp(1 + pearl / 0.2);
    return put(out, 0.16 + Math.sqrt(1 - q * q) * 0.2, 1, 1.3 + 0.5 * within(Math.hypot(x + 0.07, y + 0.34) - 0.035, 0.03), 1);
  }
  const [dx, dy] = [x, y + 0.86];
  const round = Math.atan2(dx, dy);
  const far = Math.hypot(dx * 0.86, dy);
  if (Math.abs(round) > 1.42) return;
  const spread = round / 1.3;
  const rib = Math.cos(spread * 9 * Math.PI);
  const edge = 1.62 * (1 - 0.13 * spread ** 2) + 0.045 * rib;
  const d = far - edge;
  if (d > 0.01 || Math.abs(spread) > 1.02) return;
  const k = far / edge;
  // rings, one for every year
  const ring = Math.cos(k ** 1.6 * 36);
  const bowl = 0.34 * Math.sin(Math.min(1, k * 1.05) * Math.PI) ** 0.8 * (1 - 0.35 * spread ** 2);
  put(out, bowl * 0.75 + 0.05 * rib * k + 0.006 * ring * k, within(d) * smooth(0, 0.05, 1.02 - Math.abs(spread)), 0.66 + 0.3 * (rib * 0.5 + 0.5) * k + 0.14 * ring * k + 0.5 * within(Math.abs(d + 0.02) - 0.018, 0.012));
};

// ---------- nothing is left: the sun over quiet water ----------

const drawCalm: DrawPoint = (x, y, out) => {
  const SEA = -0.2;
  const q = Math.hypot(x, y - SEA) / 0.62;
  const wide = 1 - smooth(0.8, 1.6, Math.abs(x));
  if (y > SEA) {
    if (q < 1.005) return put(out, Math.sqrt(Math.max(0, 1 - q * q)) * 0.14, within((q - 1) * 0.62), 1.45, 1);
    return put(out, 0, 0.42 * wide * (1 - smooth(1, 2.1, q)), 0.6);
  }
  const deep = (SEA - y) / 0.8;
  const swell = 0.012 + 0.03 * deep;
  const wave = Math.sin(y * 62 + 2.2 * Math.sin(x * 2.3 + y * 5)) * Math.sin(x * (5 - 2.4 * deep) + y * 21);
  // its light on the water, broken by the waves
  const path = within(Math.abs(x + 0.05 * wave) - (0.5 - 0.22 * deep) * (0.55 + 0.45 * Math.sin(y * 84)), 0.06);
  put(out, swell * wave, wide * (1 - smooth(0.55, 1, deep)) * (0.55 + 0.45 * path), mix(0.6 + 0.3 * wave, 1.5, path), path > 0.5 ? 1 : 0);
};

const DRAWN: Readonly<Record<Emblem, () => DrawPoint>> = {
  draft: () => drawLetter,
  card: () => drawPage,
  paper: () => drawPage,
  unknown: () => drawDoor,
  ask: () => drawQuestion("?"),
  overdue: () => drawHourglass,
  day: () => drawHourglass,
  behind: () => drawHourglass,
  blocked: () => drawKey,
  failing: () => drawBroken,
  found: () => drawShell,
  calm: () => drawCalm,
};

export const EMBLEMS = Object.keys(DRAWN) as Emblem[];

export const emblemSheet = (of: Emblem): Sheet => ({
  key: `home ${of}`,
  draw: DRAWN[of],
  ...(of === "ask" ? { when: (again: () => void) => whenFaceComes(`640 100px ${FACE}`, "?", again) } : {}),
});
