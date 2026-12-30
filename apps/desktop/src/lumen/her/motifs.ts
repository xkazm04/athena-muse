// What she herself is made of, to be drawn small in a screen or large behind a page (ADR 0208, 0211). Each of the fourteen has a
// motif of her own, and whoever was made on this computer has embers. A motif is a number of small pieces over the line
// of a screen, laid down as outlines and filled with one colour of the sheet: the drawing deals them into a few paths
// (Drawing.tsx). Nothing here is drawn by chance: the same screen has the same pieces, whenever it is opened.

import type { AthenaForm, BuiltInForm } from "../../lib/contract";
import { isBuiltIn } from "../meeting/forms";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}
export interface Piece {
  /** Its outline. */
  d: string;
  /** How far down it stands: in a screen that is being set up the lowest come first. */
  y: number;
}
export interface Motif {
  pieces(box: Box, n: number, seed: number): Piece[];
  /** So many pieces of it for one swallow. */
  share: number;
  /** Behind a whole page: so many pieces, and how much of the strength the lightest of them has. What covers much is
   *  dimmer, so that all of them are equally quiet. */
  behind: readonly [many: number, strength: number];
  /** Light that rises thins out at the top; what is heavy has the light on it from above. Without either it is of one
   *  strength. */
  light?: "rises" | "falls";
  /** A dark body in front of the light, and behind the pieces. */
  body?(box: Box): string;
  /** One of them, about 24 long and on its way to the right: it passes through now and then. */
  flies: string;
  /** One that waits at the door of a device that asks: its foot is at 0 0, and it is about 26 high. */
  waits: string;
}

/** Her line in a screen: so far down. */
export const LINE = 0.8;

/** A number from 0 to 1, the same for the same two. */
export const some = (i: number, k: number) => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

const r = (v: number) => Math.round(v * 100) / 100;
/** For the many points of a line: a tenth is less than half a px where a screen is largest. */
const r1 = (v: number) => Math.round(v * 10) / 10;
const TAU = Math.PI * 2;
type At = readonly [x: number, y: number];

// ---------- one small shape in many places ----------

export interface Bird {
  x: number;
  y: number;
  a: number;
  s: number;
}

/** A shape as its corners, to be laid down wherever one stands. */
const cornersOf = (shape: string) => [...shape.matchAll(/([MLCZ])|(-?(?:\d*\.\d+|\d+))/g)].map(([word, letter]) => letter ?? Number(word));
type Corners = ReturnType<typeof cornersOf>;

function laid(corners: Corners, { x, y, a, s }: Bird): string {
  const [cos, sin] = [Math.cos((a * Math.PI) / 180) * s, Math.sin((a * Math.PI) / 180) * s];
  let d = "";
  let px: number | null = null;
  for (const c of corners) {
    if (typeof c === "string") d += c;
    else if (px === null) px = c;
    else {
      d += `${r(x + px * cos - c * sin)} ${r(y + px * sin + c * cos)} `;
      px = null;
    }
  }
  return d;
}

/** The currents her hair flies in, in shares of the screen: from, two points that pull, to. */
const CURRENTS: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
  [-0.06, 0.62, 0.3, 0.86, 0.44, 0.24, 1.06, 0.14],
  [-0.06, 0.36, 0.26, 0.6, 0.5, 0.1, 1.06, -0.04],
  [-0.02, 0.8, 0.4, 0.82, 0.6, 0.52, 1.06, 0.4],
];

/** `n` of them over the line of a screen, along the currents: most are small and close to their current, one in nine is
 *  large and near. `turns`: how far each may be turned out of its current, in degrees. */
export function flight({ x, y, w, h }: Box, n: number, seed: number, { turns = 26, large = 1 } = {}): Bird[] {
  // many are a current, few are birds
  const size = large * (Math.sqrt((w * h) / n) / 25) * Math.min(1, 8 / Math.sqrt(n));
  const lift = (some(seed, 1) - 0.5) * 0.12;
  return Array.from({ length: n }, (_, i) => {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = CURRENTS[i % 3]!;
    const u = (Math.floor(i / 3) + some(i, seed)) / Math.ceil(n / 3);
    const v = 1 - u;
    const at = (a: number, b: number, c: number, d: number) => v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
    const to = (a: number, b: number, c: number, d: number) => v * v * (b - a) + 2 * v * u * (c - b) + u * u * (d - c);
    const near = i % 9 === 4;
    const off = (some(i, seed + 3) + some(i, seed + 4) - 1) * (near ? 0.24 : 0.075);
    return {
      x: x + at(x0, x1, x2, x3) * w,
      y: Math.min(y + (LINE - 0.04) * h, y + (at(y0, y1, y2, y3) + off + lift) * h),
      a: (Math.atan2(to(y0, y1, y2, y3) * h, to(x0, x1, x2, x3) * w) * 180) / Math.PI + (some(i, seed + 5) - 0.5) * turns,
      s: size * (near ? 1.2 + some(i, 9) * 0.9 : 0.34 + some(i, 8) * 0.42),
    };
  });
}

// ---------- lines that swell and thin out ----------

/** A line through these points, as an outline: `wide` is half its width along the way, from 0 to 1. */
function ribbon(points: readonly At[], wide: (u: number) => number): string {
  const last = points.length - 1;
  const side = (way: 1 | -1): At[] =>
    points.map(([x, y], i) => {
      const [ax, ay] = points[Math.max(0, i - 1)]!;
      const [bx, by] = points[Math.min(last, i + 1)]!;
      const long = Math.hypot(bx - ax, by - ay) || 1;
      const out = way * wide(i / last);
      return [x - ((by - ay) / long) * out, y + ((bx - ax) / long) * out];
    });
  const round = [...side(1), ...side(-1).reverse()];
  const [first] = round;
  let d = `M${r1(first![0])} ${r1(first![1])}`;
  for (let i = 1; i < round.length; i++) {
    const [x, y] = round[i]!;
    const [nx, ny] = round[Math.min(round.length - 1, i + 1)]!;
    d += `Q${r1(x)} ${r1(y)} ${r1((x + nx) / 2)} ${r1((y + ny) / 2)}`;
  }
  return `${d}Z`;
}
const along = (steps: number, at: (u: number) => At): At[] => Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
const bend = ([ax, ay]: At, [bx, by]: At, [cx, cy]: At, [dx, dy]: At, u: number): At => {
  const v = 1 - u;
  const mix = (a: number, b: number, c: number, d: number) => v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
  return [mix(ax, bx, cx, dx), mix(ay, by, cy, dy)];
};
/** Thick in the middle, a point at both ends. */
const swells = (most: number) => (u: number) => most * Math.sin(Math.PI * u) ** 0.8;
/** The px of this drawing in which a hair is one hair, however large the screen is. */
const hairOf = ({ w, h }: Box) => Math.sqrt(w * h) / 390;
const circle = (x: number, y: number, radius: number, way: 0 | 1 = 1) => `M${r(x - radius)} ${r(y)}A${r(radius)} ${r(radius)} 0 1 ${way} ${r(x + radius)} ${r(y)}A${r(radius)} ${r(radius)} 0 1 ${way} ${r(x - radius)} ${r(y)}Z`;

// ---------- the shapes ----------

/** A swallow in flight to the right, both wings up; about 24 long. */
export const BIRD = "M10-1C7-2.6 5-2.6 3.6-2.4 4-6.4 3-10.6-.4-14.6-.2-9.6-1.4-5.4-3.4-2.2-7.4-5-12-6.4-17-6.4-12-3.4-8.4-.4-6 1.8-9 3-11.6 4.6-14 7-9.4 5.8-5 4.6-1 3.4 3.4 2.2 7.2.8 10-1Z";
/** The same bird from the side, sitting; its feet are at 0 0. */
const SITS = "M-21 5C-15 1-10-3-7-8-4-15 2-19 8-18.4 9.4-22 14.4-22.6 16.2-19.4L20.6-18 16-16.4C15.8-9 9-2.6 1-1.6-5-.8-13 2.2-21 5Z";
const SPLINTER = "M18-1L2-4-17-0.4ZM16 0.4L-15 1-3 3.6Z";
const DROP = "M0-15C2.4-8 5.4-4 5.4 0.4 5.4 3.8 3 6 0 6-3 6-5.4 3.8-5.4 0.4-5.4-4-2.4-8 0-15Z";
const EMBER = "M0-6.4C2.6-3.2 4 -1.4 4 0.8 4 3 2.2 4.6 0 4.6-2.2 4.6-4 3-4 0.8-4-1.4-2.6-3.2 0-6.4Z";
const STAR = "M0-13C1-3.4 3.4-1 13 0 3.4 1 1 3.4 0 13-1 3.4-3.4 1-13 0-3.4-1-1-3.4 0-13Z";
/** One strand of a braid, over the next one. */
const BRAID = "M-6.4 2.4C-4.4-2.6 1.4-4.6 6.4-2.4 4.4 2.6-1.4 4.6-6.4 2.4Z";

const SHARD = cornersOf(SPLINTER);
const SWALLOW = cornersOf(BIRD);
const LAID = { drop: cornersOf(DROP), ember: cornersOf(EMBER), star: cornersOf(STAR), braid: cornersOf(BRAID) };

/** Several birds as one outline. */
export const outline = (birds: readonly Bird[]): string => birds.map((b) => laid(SWALLOW, b)).join("");

/** A crystal of frost: six arms, each with two pairs of twigs. */
const crystal = (x: number, y: number, size: number): string => {
  const arms = Array.from({ length: 6 }, (_, k) => {
    const a = (k * TAU) / 6 - TAU / 4;
    const to = (far: number, turn: number, from: At): At => [from[0] + Math.cos(a + turn) * far, from[1] + Math.sin(a + turn) * far];
    const spike = (from: At, end: At, wide: number) => ribbon([from, [(from[0] + end[0]) / 2, (from[1] + end[1]) / 2], end], (u) => wide * (1 - u * 0.75));
    const twigs = [0.42, 0.68].flatMap((u) => [-1, 1].map((s) => spike(to(size * u, 0, [x, y]), to(size * 0.3 * (1.35 - u), (s * TAU) / 6, to(size * u, 0, [x, y])), size * 0.045)));
    return spike([x, y], to(size, 0, [x, y]), size * 0.07) + twigs.join("");
  });
  return arms.join("");
};

/** The stroke of a brush that is nearly a circle, in hairs that dry out one after the other. */
function brushed(x: number, y: number, radius: number, thick: number, hairs: number, seed: number): Piece[] {
  return Array.from({ length: hairs }, (_, i) => {
    const across = hairs > 1 ? i / (hairs - 1) - 0.5 : 0;
    const from = -1.9 + some(i, seed) * 0.16 + Math.abs(across) * 0.3;
    // the inner hairs run dry first
    const long = 5.5 - some(i, seed + 1) * 1.7 - (across < 0 ? 0.5 : 0);
    const own = ((thick * 1.15) / hairs) * (0.55 + some(i, seed + 2) * 0.6);
    const points = along(22, (u) => {
      const a = from + long * u;
      const out = radius + across * thick * (1 - 0.42 * u) + Math.sin(u * 5 + 1) * radius * 0.022;
      return [x + Math.cos(a) * out, y + Math.sin(a) * out];
    });
    return { d: ribbon(points, (u) => own * Math.min(1, u * 14) * (1 - u ** 3 * 0.92)), y };
  });
}

// ---------- the fourteen, and whoever was made here ----------

const flock: Motif = {
  share: 1,
  behind: [420, 1],
  pieces: (box, n, seed) => flight(box, n, seed).map((b) => ({ d: laid(SWALLOW, b), y: b.y })),
  flies: BIRD,
  waits: SITS,
};

/** Splinters that have found their places: all of them lie in the current. */
const glass: Motif = {
  share: 0.6,
  behind: [260, 0.95],
  light: "falls",
  pieces: (box, n, seed) => flight(box, n, seed, { turns: 9, large: 1.15 }).map((b) => ({ d: laid(SHARD, b), y: b.y })),
  flies: SPLINTER,
  waits: "M-1 0L-8-9-2-26ZM1 0L0-26 8-19 7-7Z",
};

/** The one stroke of the brush behind the storyteller, and the grass in front of him. */
const narrator: Motif = {
  share: 0.3,
  behind: [44, 0.5],
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const radius = Math.min(w * 0.34, h * 0.3);
    const hairs = Math.max(7, Math.round(n * 0.7));
    const [cx, cy] = [x + w * 0.55, y + h * 0.42];
    const grass = Math.max(3, n - hairs);
    return [
      ...brushed(cx, cy, radius, radius * 0.3, hairs, seed),
      ...Array.from({ length: grass }, (_, i): Piece => {
        const at = x + w * ((i + some(i, seed + 6)) / grass);
        const foot = y + h * (LINE - 0.012);
        const long = h * (0.05 + 0.09 * some(i, seed + 7));
        return { d: ribbon(along(5, (u) => [at + long * 0.9 * u * u, foot - long * u]), (u) => hairOf(box) * 1.5 * (1 - u)), y: foot };
      }),
    ];
  },
  flies: ribbon(along(8, (u) => [-14 + 28 * u, Math.sin(u * 3.4) * -3]), (u) => 2.6 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1))),
  waits: brushed(0, -13, 10.6, 4.6, 5, 3).map((p) => p.d).join(""),
};

/** Curtains of northern light. */
const sky: Motif = {
  share: 1.1,
  behind: [260, 0.34],
  light: "rises",
  pieces({ x, y, w, h }, n, seed) {
    const turn = some(seed, 2) * 1.4;
    return Array.from({ length: n }, (_, i) => {
      const back = i % 3 === 2;
      const of = Math.ceil(n * (back ? 1 / 3 : 2 / 3));
      const u = ((back ? Math.floor(i / 3) : Math.floor(i / 3) * 2 + (i % 3)) + 0.5) / of;
      // a curtain is folded: where it turns its rays stand close
      const at = x + w * (u * 1.1 - 0.05 + 0.055 * Math.sin(u * 15 + turn + (back ? 2 : 0)));
      const foot = y + h * ((back ? 0.5 : 0.7) - 0.1 * Math.sin(u * 5.4 + turn + (back ? 2.4 : 0)));
      const long = h * (back ? 0.26 : 0.42) * (0.72 + 0.4 * Math.sin(u * 23 + turn) ** 2 + 0.2 * some(i, seed));
      const wide = (w / of) * 0.8;
      return { d: `M${r(at - wide)} ${r(foot)}Q${r(at - wide * 0.4)} ${r(foot - long * 0.6)} ${r(at)} ${r(foot - long)}Q${r(at + wide * 0.4)} ${r(foot - long * 0.6)} ${r(at + wide)} ${r(foot)}Q${r(at)} ${r(foot + wide * 1.4)} ${r(at - wide)} ${r(foot)}Z`, y: foot };
    });
  },
  flies: STAR,
  waits: "M-13 0C-12-8-11-15-10-22-8.6-14-7.6-7-7 0ZM-4 0C-3-10-1.6-19 0-28 1.6-19 3 -10 4 0ZM7 0C7.6-7 8.6-12 10-18 11-12 12-7 13 0Z",
};

/** Plates of stone: whole to one side, and coming apart to the other. */
const stone: Motif = {
  share: 0.62,
  behind: [420, 0.3],
  light: "falls",
  pieces({ x, y, w, h }, n, seed) {
    const across = Math.max(4, Math.round(Math.sqrt((n * w * 1.5) / h)));
    const down = Math.max(3, Math.round((across * h * 0.72) / w));
    const [cw, ch] = [(w * 1.08) / across, (h * 0.78) / down];
    /** Where four plates meet: the same for all four. */
    const joint = (i: number, j: number): At => [
      x - w * 0.04 + (i + (some(i * 31 + j, seed) - 0.5) * 0.62) * cw,
      y + h * (LINE - 0.012) - (j === 0 ? 0 : (j + (some(i * 17 + j, seed + 1) - 0.5) * 0.62) * ch),
    ];
    const all: Piece[] = [];
    for (let i = 0; i < across; i++)
      for (let j = 0; j < down; j++) {
        const u = (i + 0.5) / across;
        const up = (j + 0.5) / down;
        // a slope that falls to the right, and what has come off it
        const over = up - (0.95 - 0.95 * u ** 1.3);
        if (over > 0.34 || (over > 0 && some(i * 7 + j, seed + 2) < 0.35 + over)) continue;
        const loose = Math.max(0, over + 0.22) * 1.2 + u * 0.12;
        const plate = [joint(i, j), joint(i + 1, j), joint(i + 1, j + 1), joint(i, j + 1)];
        const mid: At = [plate.reduce((s, p) => s + p[0], 0) / 4, plate.reduce((s, p) => s + p[1], 0) / 4];
        const less = 0.93 - loose * 0.75;
        if (less < 0.2) continue;
        const turn = (some(i * 5 + j, seed + 3) - 0.5) * loose * 2.4;
        const [cos, sin] = [Math.cos(turn) * less, Math.sin(turn) * less];
        const [ox, oy] = [mid[0] + loose * cw * 0.9, mid[1] - loose * ch * 0.7];
        // a plate stays over the line, whichever way it lies
        const foot = y + h * (LINE - 0.012);
        all.push({ d: `M${plate.map(([px, py]) => `${r(ox + (px - mid[0]) * cos - (py - mid[1]) * sin)} ${r(Math.min(foot, oy + (px - mid[0]) * sin + (py - mid[1]) * cos))}`).join("L")}Z`, y: oy });
      }
    return all;
  },
  flies: "M-10-3L-1-7 9-2 6 5-6 6Z",
  waits: "M-13 0L-15-5-9-9 10-8 14-3 12 0ZM-9-10L-10-15-4-18 8-17 10-12 8-9ZM-4-19L-5-23 0-27 6-25 6-20 3-18Z",
};

/** The first light around a dark disc: a ring that is thicker where the light breaks out, and what streams from it. */
const discOf = ({ x, y, w, h }: Box): [number, number, number] => [x + w * 0.52, y + h * 0.42, Math.min(w * 0.29, h * 0.24)];
const eclipse: Motif = {
  share: 0.8,
  behind: [190, 0.5],
  body: (box) => circle(...discOf(box)),
  pieces(box, n, seed) {
    const [cx, cy, radius] = discOf(box);
    const hair = hairOf(box);
    const bead = -2.35;
    const [bx, by] = [cx + Math.cos(bead) * radius, cy + Math.sin(bead) * radius];
    const ring = circle(cx + Math.cos(bead) * radius * 0.035, cy + Math.sin(bead) * radius * 0.035, radius * 1.075) + circle(cx, cy, radius, 0);
    return [
      { d: ring, y: cy },
      { d: laid(LAID.star, { x: bx + Math.cos(bead) * radius * 0.05, y: by + Math.sin(bead) * radius * 0.05, a: 0, s: (radius / 13) * 0.46 }), y: cy },
      ...Array.from({ length: Math.max(0, n - 2) }, (_, i): Piece => {
        const a = (i / (n - 2)) * TAU + some(i, seed) * 0.1;
        // it streams away from where the light breaks out
        const lee = (1 - Math.cos(a - bead)) / 2;
        const long = radius * (0.14 + 0.95 * lee ** 1.6 * (0.45 + 0.75 * some(i, seed + 1)));
        const sweep = 0.2 + 0.5 * lee;
        const points = along(7, (u) => {
          const [far, at] = [radius * 1.05 + long * u, a + Math.sin(a - bead) * -sweep * u * u];
          return [cx + Math.cos(at) * far, cy + Math.sin(at) * far];
        });
        return { d: ribbon(points, (u) => hair * 1.25 * (1 - u) ** 0.8), y: Math.min(points[7]![1], cy + radius) };
      }),
    ];
  },
  flies: STAR,
  waits: `${circle(-1, -13.8, 13)}${circle(0, -13, 10.6, 0)}`,
};

/** Smoke that drifts through: threads that lie close, open, and close again. */
const breath: Motif = {
  share: 0.3,
  behind: [40, 0.62],
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const hair = hairOf(box);
    const turn = some(seed, 4);
    return Array.from({ length: n }, (_, i) => {
      const k = i / Math.max(1, n - 1) - 0.5;
      const points = along(22, (u) => {
        const open = 0.05 + 0.5 * Math.sin(u * 4.1 + turn + 0.5) ** 2;
        const all = 0.4 + 0.13 * Math.sin(u * 5.3 + turn);
        return [x + w * (1.1 * u - 0.05 + 0.05 * Math.sin(k * 6 + u * 5)), y + h * (all + k * open + 0.055 * Math.sin(u * 8 + k * 4.5 + turn))];
      });
      return { d: ribbon(points, (u) => hair * (0.35 + (0.4 + 1.3 * some(i, seed)) * Math.sin(u * 7 + k * 5) ** 2)), y: points[11]![1] };
    });
  },
  flies: ribbon(along(12, (u) => [-14 + 28 * u, Math.sin(u * TAU) * 4]), swells(2)),
  waits: [-1, 0, 1].map((k) => ribbon(along(14, (u) => [k * (1 + 8 * u) + Math.sin(u * 5 + k) * 4 * (0.4 + u), -26 * u]), swells(1.7))).join(""),
};

/** Folds of cloth that hang from one shoulder, and the braid along their hem. */
const battoulah: Motif = {
  share: 0.75,
  behind: [170, 0.45],
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const hair = hairOf(box);
    const at = (u: number, k: number): At => {
      const [ax, ay] = bend([-0.04, -0.06], [0.2, 0.34], [0.62, 0.26], [1.05, -0.08], u);
      const [bx, by] = bend([-0.05, 0.5], [0.24, 0.98], [0.74, 0.72], [1.05, 0.16], u);
      return [x + w * (ax + (bx - ax) * k), y + h * (ay + (by - ay) * k)];
    };
    const folds = Math.max(6, Math.round(n * 0.26));
    const braid = Math.max(16, Math.round(n * 0.5));
    const size = (Math.hypot(w, h * 0.6) / braid / 13) * 1.9;
    return [
      ...Array.from({ length: folds }, (_, i): Piece => {
        // folds lie close where the cloth is drawn together
        const k = 0.9 * ((i + 0.3 * some(i, seed)) / folds) ** 0.72;
        const [from, to] = [some(i, seed + 1) * 0.16, 1 - some(i, seed + 2) * 0.2];
        const points = along(16, (u) => at(from + (to - from) * u, k + 0.02 * Math.sin(u * 4 + i)));
        return { d: ribbon(points, swells(hair * (0.7 + 3.4 * some(i, seed + 3) ** 2.4))), y: points[8]![1] };
      }),
      ...Array.from({ length: braid }, (_, i): Piece => {
        const u = (i + 0.5) / braid;
        const [px, py] = at(u, 1);
        const [qx, qy] = at(u + 0.01, 1);
        return { d: laid(LAID.braid, { x: px, y: py, a: (Math.atan2(qy - py, qx - px) * 180) / Math.PI + 24, s: size }), y: py };
      }),
    ];
  },
  flies: ribbon(along(12, (u) => [-15 + 30 * u, Math.sin(u * 4.4) * -4]), swells(3)),
  waits: "M-3-27C-1-28.4 1-28.4 3-27 4.4-24.6 3.4-21.4 0-20-3.4-21.4-4.4-24.6-3-27ZM-4-18.6L4-18.6 4.6-16-4.6-16ZM-5-14.4L-2.6-14.4-4-0-9-1ZM-1.4-14.4L1.4-14.4 2 0-2 0ZM2.6-14.4L5-14.4 9-1 4 0Z",
};

/** Feathers of frost that grow in from the edge. */
const frost: Motif = {
  share: 0.95,
  behind: [230, 0.5],
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const hair = hairOf(box);
    const all: Piece[] = [];
    // from the corner under her line, and from the one over against it: where a window freezes first
    const corners = [
      { at: [x - w * 0.02, y + h * (LINE + 0.01)] as At, from: -1.42, to: -0.16, long: Math.min(w * 0.85, h * 1.2) },
      { at: [x + w * 1.02, y - h * 0.03] as At, from: Math.PI - 0.2, to: Math.PI - 1.36, long: Math.min(w * 0.62, h * 0.95) },
    ];
    const each = 4;
    const barbs = Math.max(5, Math.round(n / (corners.length * each)) - 1);
    corners.forEach(({ at: foot, from, to, long: most }, c) => {
      for (let s = 0; s < each; s++) {
        const key = c * 10 + s;
        const lean = from + ((to - from) * (s + 0.2 + 0.6 * some(key, seed))) / each;
        // none grows down through her line
        const long = Math.min(most * (0.62 + 0.38 * some(key, seed + 1)), c ? (h * 0.72) / Math.sin(Math.min(Math.PI / 2, Math.PI - lean + 0.22)) : Infinity);
        const way = (u: number) => lean + (c ? -1 : 1) * 0.22 * u;
        const at = (u: number): At => [foot[0] + Math.cos(way(u)) * long * u, foot[1] + Math.sin(way(u)) * long * u];
        all.push({ d: ribbon(along(8, at), (u) => hair * 1.6 * (1 - u * 0.85)), y: at(0.5)[1] });
        for (let i = 1; i <= barbs; i++) {
          const u = 0.12 + (0.84 * i) / barbs;
          const side = i % 2 ? 1 : -1;
          const [px, py] = at(u);
          const barb = long * (0.03 + 0.24 * (1 - u) ** 0.8 * (0.7 + 0.5 * some(i + key * 50, seed + 2)));
          const a = way(u) + side * 0.92;
          const end: At = [px + Math.cos(a) * barb, py + Math.sin(a) * barb];
          const twig = (share: number) => {
            const [tx, ty] = [px + (end[0] - px) * share, py + (end[1] - py) * share];
            const [dx, dy] = [Math.cos(a - side * 0.85) * barb * 0.36 * (1.2 - share), Math.sin(a - side * 0.85) * barb * 0.36 * (1.2 - share)];
            return ribbon([[tx, ty], [tx + dx / 2, ty + dy / 2], [tx + dx, ty + dy]], (v) => hair * 0.75 * (1 - v));
          };
          all.push({ d: ribbon([[px, py], [(px + end[0]) / 2, (py + end[1]) / 2], end], (v) => hair * 1.3 * (1 - v * 0.9)) + twig(0.34) + twig(0.62), y: py });
        }
      }
    });
    return all;
  },
  flies: crystal(0, 0, 11),
  waits: crystal(0, -13, 13),
};

/** Ink that stands up out of its pool in spikes, and the drops that have left it. */
const ink: Motif = {
  share: 0.5,
  behind: [150, 0.55],
  light: "falls",
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const foot = y + h * (LINE - 0.004);
    const drops = Math.round(n * 0.3);
    const spikes = Math.max(9, n - drops);
    const mid = 0.52 + (some(seed, 3) - 0.5) * 0.06;
    const reach = Math.min(0.42, (h / w) * 0.85);
    /** How high the ink stands so far from its middle, from -1 to 1. */
    const swell = (off: number) => Math.exp(-3.2 * off * off);
    return [
      ...Array.from({ length: spikes }, (_, i): Piece => {
        const off = ((i + 0.5) / spikes) * 2 - 1;
        const at = x + w * (mid + off * reach);
        const high = h * swell(off) * (0.3 + 0.3 * some(i, seed + 1) ** 1.4) + h * 0.03;
        const wide = ((w * reach) / spikes) * (1.5 + 1.3 * swell(off));
        const tip = at + off * high * 0.62;
        const up = foot - high;
        return { d: `M${r(at - wide)} ${r(foot)}C${r(at - wide * 0.34)} ${r(foot - high * 0.16)} ${r(at + (tip - at) * 0.4 - wide * 0.16)} ${r(foot - high * 0.5)} ${r(tip)} ${r(up)}C${r(at + (tip - at) * 0.4 + wide * 0.16)} ${r(foot - high * 0.5)} ${r(at + wide * 0.34)} ${r(foot - high * 0.16)} ${r(at + wide)} ${r(foot)}Z`, y: foot - high * 0.4 };
      }),
      ...Array.from({ length: drops }, (_, i): Piece => {
        const off = (some(i, seed + 4) - 0.5) * 1.7;
        const up = some(i, seed + 5);
        const py = foot - h * (0.3 * swell(off) + 0.12 + 0.34 * up);
        return { d: circle(x + w * (mid + off * reach * (1 + 0.3 * up)), py, hairOf(box) * (1.1 + 3.4 * (1 - up) * some(i, seed + 6))), y: py };
      }),
    ];
  },
  flies: DROP,
  waits: "M0-27C4-17 9-12 9-6 9-1.6 5 1 0 1-5 1-9-1.6-9-6-9-12-4-17 0-27Z",
};

/** Currents of light that flow from one star, to both sides. */
const first: Motif = {
  share: 0.46,
  behind: [56, 0.6],
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const hair = hairOf(box);
    const star: At = [x + w * 0.5, y + h * 0.24];
    const lines = Math.max(8, n - 1);
    return [
      { d: laid(LAID.star, { x: star[0], y: star[1], a: 0, s: (Math.min(w, h) / 13) * 0.13 }), y: star[1] },
      ...Array.from({ length: lines }, (_, i): Piece => {
        const way = i % 2 ? 1 : -1;
        const k = (Math.floor(i / 2) + 0.4 + 0.5 * some(i, seed)) / Math.ceil(lines / 2);
        const wide = Math.min(0.62, (h / w) * 1.05) * (0.12 + k);
        const points = along(16, (u) => {
          const [px, py] = bend([0, 0], [wide * 0.42, -0.1 - 0.3 * k], [wide * 1.3, 0.1], [wide * (0.92 + 0.25 * some(i, seed + 1)), LINE - 0.26 - 0.16 * k], u);
          return [star[0] + way * w * (px + 0.028 * Math.sin(u * 9 + i * 0.7) * u), Math.min(y + h * (LINE - 0.015), star[1] + h * py)];
        });
        return { d: ribbon(points, (u) => hair * (0.2 + 1.15 * Math.sin(Math.PI * u) ** 1.6 * (0.2 + some(i, seed + 2) ** 1.5))), y: points[9]![1] };
      }),
    ];
  },
  flies: STAR,
  waits: "M0-29C1.2-17 4-14.4 14-13 4-11.6 1.2-9 0 3-1.2-9-4-11.6-14-13-4-14.4-1.2-17 0-29Z",
};

/** The cut edges of nine sheets that hang one behind the other: the same opening in each, a little smaller further back. */
const SHEETS = 9;
const paper: Motif = {
  share: 0.4,
  behind: [90, 0.55],
  light: "falls",
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const [cx, foot] = [x + w * (0.53 + (some(seed, 1) - 0.5) * 0.08), y + h * (LINE - 0.012)];
    const turn = some(seed, 2) * TAU;
    const wide = Math.min(w * 0.5, h * 0.95);
    const each = Math.max(1, Math.ceil(n / SHEETS));
    /** Where the scissors were on their way from the left foot of an opening to the right one. */
    const cut = (sheet: number, u: number): At => {
      const a = Math.PI * (1 - u);
      const k = 0.24 + (0.76 * (sheet + 1)) / SHEETS;
      const waver = 1 + 0.13 * Math.sin(3 * a + turn) + 0.06 * Math.sin(7 * a + turn * 2) + 0.02 * Math.sin(13 * a + sheet);
      return [cx + Math.cos(a) * wide * k * waver, Math.min(foot, foot - Math.sin(a) * h * 0.72 * k * waver)];
    };
    return Array.from({ length: SHEETS * each }, (_, i): Piece => {
      const [sheet, part] = [i % SHEETS, Math.floor(i / SHEETS)];
      // the parts of an edge overlap a little, so that no notch is left between two of them
      const points = along(Math.max(7, Math.round(40 / each)), (u) => cut(sheet, Math.min(1, Math.max(0, (part - 0.1 + 1.2 * u) / each))));
      // the shadow a sheet throws is broad at the top of an opening and gone at its foot
      const thick = (u: number) => hairOf(box) * (0.5 + 1.9 * Math.sin(Math.PI * Math.min(1, (part + u) / each))) * (0.65 + (0.6 * sheet) / SHEETS);
      return { d: ribbon(points, thick), y: points[points.length >> 1]![1] };
    });
  },
  flies: "M-12-2L-2-6 12-3 3 1 5 6-4 2Z",
  waits: "M-12 0L-10-23-1-27-2-3ZM0-2L2-24 11-20 10 0Z",
};

/** Stars that drift along like a river, and between the great ones the lines somebody saw there. */
const constellation: Motif = {
  share: 0.9,
  behind: [330, 1],
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const hair = hairOf(box);
    const figures = Math.max(1, Math.min(4, Math.round(n / 45)));
    const each = Math.max(4, Math.min(8, Math.round((n * 0.2) / figures)));
    const great = figures * each;
    const river = flight(box, Math.max(3, n - great - figures * (each - 1)), seed);
    const wide = Math.min((w / figures) * 1.12, h * 0.62);
    /** One figure: a way from star to star that turns a little each time and never far back, as one draws a plough. */
    const figure = (f: number): At[] => {
      const from: At = [x + (w * (f + 0.5)) / figures, y + h * (0.27 + 0.2 * some(f, seed + 1))];
      let a = (some(f, seed + 2) - 0.5) * 1.6;
      const way: At[] = [[0, 0]];
      for (let i = 1; i < each; i++) {
        const [px, py] = way[i - 1]!;
        const step = 0.7 + 0.7 * some(f * 9 + i, seed + 3);
        way.push([px + Math.cos(a) * step, py + Math.sin(a) * step]);
        a += (some(f * 9 + i, seed + 4) - 0.45) * 2.1;
      }
      const [xs, ys] = [way.map((p) => p[0]), way.map((p) => p[1])];
      const mid: At = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      const size = (wide * 0.82) / Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      return way.map(([px, py]) => [from[0] + (px - mid[0]) * size, from[1] + (py - mid[1]) * size]);
    };
    const drawn = Array.from({ length: figures }, (_, i) => figure(i));
    const joined = drawn.flatMap((way) =>
      way.slice(1).map(([bx, by], i): Piece => {
        const [ax, ay] = way[i]!;
        const long = Math.hypot(bx - ax, by - ay) || 1;
        const [ox, oy] = [((by - ay) / long) * hair * 0.5, ((bx - ax) / long) * hair * 0.5];
        return { d: `M${r(ax + ox)} ${r(ay - oy)}L${r(bx + ox)} ${r(by - oy)} ${r(bx - ox)} ${r(by + oy)} ${r(ax - ox)} ${r(ay + oy)}Z`, y: (ay + by) / 2 };
      }),
    );
    return [
      ...joined,
      ...drawn.flat().map(([px, py], i): Piece => ({ d: laid(LAID.star, { x: px, y: py, a: 0, s: hair * (0.34 + 0.46 * some(i, seed + 5) ** 2) }), y: py })),
      ...river.map((b, i): Piece => ({ d: circle(r(b.x), r(b.y), hair * (0.6 + 1.7 * some(i, seed + 6) ** 3)), y: b.y })),
    ];
  },
  flies: "M-14 0L5-1.5 8-5 9.4-1.4 14 0 9.4 1.4 8 5 5 1.5Z",
  waits: "M-9-1.4L-8.4-4.4-5.4-5-8.4-5.6-9-8.6-9.6-5.6-12.6-5-9.6-4.4ZM-7-5.6L-0.6-19.4-0.2-19-6.4-5.2ZM0-13.4L1.2-19.8 7.6-21 1.2-22.2 0-28.6-1.2-22.2-7.6-21-1.2-19.8ZM0.6-19L8.6-9 8.2-8.6 0-18.6ZM9-2.4L9.7-6.3 13.6-7 9.7-7.7 9-11.6 8.3-7.7 4.4-7 8.3-6.3Z",
};

/** Hills with moonlight along their edges, which are somebody who lies on her back, and the star over her eye. */
const ridge: Motif = {
  share: 0.3,
  behind: [46, 0.62],
  light: "falls",
  pieces(box, n, seed) {
    const { x, y, w, h } = box;
    const foot = y + h * (LINE - 0.012);
    const lines = Math.max(6, n - 1);
    const hill = (u: number, at: number, broad: number) => Math.exp(-(((u - at) / broad) ** 2));
    const slip = (some(seed, 1) - 0.5) * 0.06;
    /** Brow, nose and chin to the left, then the breast and the raised knee. */
    const land = (u: number) => {
      const v = u + slip;
      return 0.4 * hill(v, 0.2, 0.09) + 0.13 * hill(v, 0.262, 0.018) + 0.1 * hill(v, 0.325, 0.022) + 0.62 * hill(v, 0.5, 0.095) + 0.3 * hill(v, 0.66, 0.1) + 0.74 * hill(v, 0.84, 0.075);
    };
    const star: At = [x + w * (0.235 - slip), y + h * 0.16];
    return [
      { d: laid(LAID.star, { x: star[0], y: star[1], a: 0, s: hairOf(box) * 1.5 }), y: star[1] },
      ...Array.from({ length: lines }, (_, i): Piece => {
        // further down the land is smoother, and its lines lie closer
        const deep = (i / lines) ** 0.8;
        const from = some(i, seed + 2) * 0.3 * (i ? 1 : 0);
        const to = 1 - some(i, seed + 3) * 0.3 * (i ? 1 : 0);
        const points = along(Math.round(18 + 16 * (1 - deep)), (k) => {
          const u = from + (to - from) * k;
          return [x + w * (u * 1.06 - 0.03), foot - h * (0.03 + 0.62 * (1 - deep)) * (0.16 + land(u + deep * 0.03)) - h * 0.004 * Math.sin(u * 40 + i)];
        });
        return { d: ribbon(points, (k) => hairOf(box) * (i ? 0.95 - 0.45 * deep : 1.7) * Math.sin(Math.PI * k) ** 0.7), y: points[points.length >> 1]![1] };
      }),
    ];
  },
  flies: "M-12 3C-13-1-8-3-6-1-5-6 2-7 4-2 8-4 13-1 12 3 6 4.4-6 4.4-12 3Z",
  waits: "M-14 0C-10-9-7-12-4-12-1-12 0-7 3-6 6-5 8-3 13 0ZM5-14L5.9-19.1 11-20 5.9-20.9 5-26 4.1-20.9-1-20 4.1-19.1Z",
};

/** Whoever was made here glows from within: embers that rise from the line and go out. */
const embers: Motif = {
  share: 0.85,
  behind: [360, 0.95],
  pieces({ x, y, w, h }, n, seed) {
    const size = Math.sqrt((w * h) / n) / 25;
    return Array.from({ length: n }, (_, i) => {
      const up = ((i + 0.5) / n) ** 1.25;
      const off = (some(i, seed) + some(i, seed + 1) - 1) * (0.16 + 0.46 * up) + 0.05 * Math.sin(up * 9 + seed);
      const py = y + h * (LINE - 0.04 - 0.74 * up);
      return { d: laid(LAID.ember, { x: x + w * (0.52 + off), y: py, a: off * 60 + (some(i, seed + 2) - 0.5) * 30, s: size * (1 - 0.72 * up) * (0.5 + 0.9 * some(i, seed + 3) ** 2) }), y: py };
    });
  },
  flies: EMBER,
  waits: "M0-28C6-19 10-14 10-7.6 10-3 6 0 0 0-6 0-10-3-10-7.6-10-12-6-14-5-19-2-17-1-22 0-28Z",
};

const MOTIFS: Readonly<Record<BuiltInForm, Motif>> = { flock, glass, narrator, sky, stone, eclipse, breath, battoulah, frost, ink, first, paper, constellation, ridge };

/** What she is made of, whoever she is. */
export const motifOf = (id: AthenaForm): Motif => (isBuiltIn(id) ? MOTIFS[id] : embers);
