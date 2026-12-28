// The shores. A land is all that lies near its cards and its name, so it follows them wherever they are moved; a fixed
// unrest, of its own for each area, makes a coast of the edge. Around all lands run the lines of equal depth, as engravers
// drew water: from one field, so that two coasts share them and no two ever cross.

import { around, grow } from "../../../../canvas/camera";
import type { Box, Spot } from "../../../../canvas/types";
import { SHORE } from "./plan";

/** Px between two readings of the field. */
const CELL = 22;
/** Px² below which a ring is a lake and not a land: no land with a card and a name on it is as small. */
const LAKE = 420_000;
/** Px: a bay with less room than twice this and the shore is land. */
const BAY = 120;
/** How round the bays are. */
const SOFT = 58;
/** Px from the coast to each line of depth. */
export const DEPTHS = [22, 50, 86, 132] as const;

const seedOf = (id: string): number => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
};
const dice = (x: number, y: number, seed: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
/** Smooth unrest between -1 and 1. */
function noise(x: number, y: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((t) => t * t * t * (t * (t * 6 - 15) + 10)) as [number, number];
  const at = (a: number, b: number) => dice(i + a, j + b, seed);
  return 2 * ((at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v) - 1;
}

/** Whether a ring runs around water inside a land: a lake would look like it meant something. */
const inland = (ring: readonly Spot[]): boolean => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = [ring[i]!, ring[(i + 1) % ring.length]!];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2 < LAKE;
};

interface Field {
  x: number;
  y: number;
  cols: number;
  rows: number;
  at: Float32Array;
}
const fieldOver = (b: Box): Field => {
  const [x, y] = [Math.floor(b.x / CELL) * CELL, Math.floor(b.y / CELL) * CELL];
  const [cols, rows] = [Math.ceil(b.w / CELL) + 2, Math.ceil(b.h / CELL) + 2];
  return { x, y, cols, rows, at: new Float32Array(cols * rows).fill(1e6) };
};

/** The lines where the field is `level`, as one path. */
function lineAt(f: Field, level: number, pools = true): string {
  const { cols, rows, at } = f;
  // of every edge that is cut: where, and the two it goes on to. An edge's name: its cell twice, and once more for the one
  // that runs down
  const [xs, ys] = [new Float64Array(2 * cols * rows), new Float64Array(2 * cols * rows)];
  const next = new Int32Array(4 * cols * rows).fill(-1);
  const edges: number[] = [];
  const cut = (i: number, j: number, down: boolean): number => {
    const name = 2 * (j * cols + i) + (down ? 1 : 0);
    const a = at[j * cols + i]! - level;
    const b = at[(down ? j + 1 : j) * cols + (down ? i : i + 1)]! - level;
    const t = a / (a - b);
    xs[name] = f.x + (i + (down ? 0 : t)) * CELL;
    ys[name] = f.y + (j + (down ? t : 0)) * CELL;
    return name;
  };
  const on = (p: number, q: number) => {
    if (next[2 * p] === -1) {
      next[2 * p] = q;
      edges.push(p);
    } else next[2 * p + 1] = q;
  };
  const tie = (a: number, b: number) => {
    on(a, b);
    on(b, a);
  };
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const o = j * cols + i;
      const kind = (at[o]! < level ? 8 : 0) | (at[o + 1]! < level ? 4 : 0) | (at[o + cols + 1]! < level ? 2 : 0) | (at[o + cols]! < level ? 1 : 0);
      if (kind === 0 || kind === 15) continue;
      const t = () => cut(i, j, false);
      const r = () => cut(i + 1, j, true);
      const b = () => cut(i, j + 1, false);
      const l = () => cut(i, j, true);
      if (kind === 1 || kind === 14) tie(l(), b());
      else if (kind === 2 || kind === 13) tie(b(), r());
      else if (kind === 3 || kind === 12) tie(l(), r());
      else if (kind === 4 || kind === 11) tie(t(), r());
      else if (kind === 6 || kind === 9) tie(t(), b());
      else if (kind === 7 || kind === 8) tie(l(), t());
      else if (kind === 5) {
        tie(l(), t());
        tie(b(), r());
      } else {
        tie(l(), b());
        tie(t(), r());
      }
    }
  const out: string[] = [];
  const met = new Uint8Array(2 * cols * rows);
  const n = (v: number) => Math.round(v * 10) / 10;
  for (const first of edges) {
    if (met[first]) continue;
    const ring: Spot[] = [];
    for (let p = first; p !== -1; ) {
      met[p] = 1;
      ring.push({ x: xs[p]!, y: ys[p]! });
      const [q, or] = [next[2 * p]!, next[2 * p + 1]!];
      p = q !== -1 && !met[q] ? q : or !== -1 && !met[or] ? or : -1;
    }
    // a pool of a few px says nothing
    if (ring.length < 14 || (!pools && inland(ring))) continue;
    const half = (i: number): Spot => {
      const [a, b] = [ring[i % ring.length]!, ring[(i + 1) % ring.length]!];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const from = half(ring.length - 1);
    let d = `M${n(from.x)} ${n(from.y)}`;
    for (let i = 0; i < ring.length; i++) {
      const to = half(i);
      d += `Q${n(ring[i]!.x)} ${n(ring[i]!.y)} ${n(to.x)} ${n(to.y)}`;
    }
    out.push(`${d}Z`);
  }
  return out.join("");
}

/** How far each reading is from the nearest one that is off (exact, after Felzenszwalb and Huttenlocher), in px. */
function farFrom(off: (i: number) => boolean, cols: number, rows: number): Float32Array {
  const out = new Float32Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = off(i) ? 0 : 1e9;
  const most = Math.max(cols, rows);
  const row = new Float64Array(most);
  const v = new Int32Array(most);
  const z = new Float64Array(most + 1);
  const along = (n: number, from: number, step: number) => {
    for (let k = 0; k < n; k++) row[k] = out[from + k * step]!;
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = 0;
      for (;;) {
        const p = v[k]!;
        s = (row[q]! + q * q - row[p]! - p * p) / (2 * q - 2 * p);
        if (k > 0 && s <= z[k]!) k--;
        else break;
      }
      v[++k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1]! < q) k++;
      out[from + q * step] = (q - v[k]!) ** 2 + row[v[k]!]!;
    }
  };
  for (let i = 0; i < cols; i++) along(rows, i, cols);
  for (let j = 0; j < rows; j++) along(cols, j * cols, 1);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(out[i]!) * CELL;
  return out;
}

/** Takes the steps of the grid out of a field: each reading becomes the middle of those around it, twice. */
function smooth(at: Float32Array, cols: number, rows: number): Float32Array {
  let was = at;
  for (let turn = 0; turn < 2; turn++) {
    const now = was.slice();
    for (let j = 1; j < rows - 1; j++)
      for (let i = 1; i < cols - 1; i++) {
        const o = j * cols + i;
        let sum = 0;
        for (const d of [-cols, 0, cols]) sum += was[o + d - 1]! + 2 * was[o + d]! + was[o + d + 1]!;
        now[o] = sum / 12;
      }
    was = now;
  }
  return was;
}

export interface Coast {
  lands: readonly { id: string; hue: number; d: string }[];
  depths: readonly string[];
}

/** Px of sea reckoned around a land. */
const ROOM = SHORE + BAY + DEPTHS[DEPTHS.length - 1]! + 70;
interface Land {
  id: string;
  hue: number;
  boxes: readonly Box[];
}

/** How deep it is around one land, below zero on it. */
function depthsOf(land: Land): Field {
  const whole = around(land.boxes);
  const f = fieldOver(grow(whole, ROOM));
  const seed = seedOf(land.id);
  const near = new Float32Array(f.at.length).fill(1e6);
  for (let j = 0; j < f.rows; j++)
    for (let i = 0; i < f.cols; i++) {
      const [x, y] = [f.x + i * CELL, f.y + j * CELL];
      let sum = 0;
      let nearest = Infinity;
      for (const b of land.boxes) {
        const dx = Math.max(b.x - x, 0, x - b.x - b.w);
        const dy = Math.max(b.y - y, 0, y - b.y - b.h);
        const d = Math.sqrt(dx * dx + dy * dy);
        nearest = Math.min(nearest, d);
        if (d < 480) sum += Math.exp(-d / SOFT);
      }
      // many near ones round the bay between them, but none pushes the shore out by much
      near[j * f.cols + i] = (sum > 0 ? Math.max(-SOFT * Math.log(sum), nearest - 48) : nearest) - SHORE;
    }
  // out by a bay and back again: what the tide would not reach becomes land
  const inner = farFrom((i) => near[i]! > BAY, f.cols, f.rows);
  const dry = near.map((d, i) => (d <= 0 || inner[i]! > BAY ? 1 : 0));
  // no bay from the side: what has land over it and under it is land
  for (let i = 0; i < f.cols; i++) {
    let [top, foot] = [f.rows, -1];
    for (let j = 0; j < f.rows; j++) if (dry[j * f.cols + i]) [top, foot] = [Math.min(top, j), j];
    for (let j = top; j <= foot; j++) dry[j * f.cols + i] = 1;
  }
  const [offshore, ashore] = [farFrom((i) => dry[i] === 1, f.cols, f.rows), farFrom((i) => dry[i] === 0, f.cols, f.rows)];
  const flat = smooth(dry.map((d, i) => (d ? CELL / 2 - ashore[i]! : offshore[i]! - CELL / 2)), f.cols, f.rows);
  for (let j = 0; j < f.rows; j++)
    for (let i = 0; i < f.cols; i++) {
      const o = j * f.cols + i;
      const depth = flat[o]!;
      const [x, y] = [f.x + i * CELL, f.y + j * CELL];
      const [u, v] = [x - whole.x, y - whole.y];
      const rough = 34 * noise(u / 300, v / 300, seed) + 13 * noise(u / 96, v / 96, seed + 7);
      f.at[o] = depth + rough * (depth > 0 ? Math.max(0.25, 1 - depth / 190) : 1);
    }
  return f;
}

interface Surveyed {
  of: string;
  field: Field;
  d: string;
}
/** The lands as they were last: while a card is carried only its own is surveyed anew. */
const SURVEYED = new Map<string, Surveyed>();
/** Lands remembered; more are those of designs one has left. */
const KNOWN = 60;
function surveyed(land: Land): Surveyed {
  const of = land.boxes.map((b) => `${b.x},${b.y},${b.w},${b.h}`).join(";");
  const known = SURVEYED.get(land.id);
  if (known?.of === of) return known;
  const field = depthsOf(land);
  const now = { of, field, d: lineAt(field, 0, false) };
  SURVEYED.delete(land.id);
  SURVEYED.set(land.id, now);
  if (SURVEYED.size > KNOWN) SURVEYED.delete(SURVEYED.keys().next().value!);
  return now;
}

/** The coast of each land from the boxes that stand on it. */
export function coastOf(lands: readonly Land[]): Coast {
  const own = lands.filter((l) => l.boxes.length);
  if (!own.length) return { lands: [], depths: [] };
  const sea = fieldOver(grow(around(own.flatMap((l) => l.boxes)), ROOM + CELL));
  const out = own.map((land) => {
    const { field: f, d } = surveyed(land);
    const [a, b] = [Math.round((f.x - sea.x) / CELL), Math.round((f.y - sea.y) / CELL)];
    for (let j = Math.max(0, -b); j < f.rows && j + b < sea.rows; j++)
      for (let i = Math.max(0, -a); i < f.cols && i + a < sea.cols; i++) {
        const o = (j + b) * sea.cols + i + a;
        const value = f.at[j * f.cols + i]!;
        if (value < sea.at[o]!) sea.at[o] = value;
      }
    return { id: land.id, hue: land.hue, d };
  });
  return { lands: out, depths: DEPTHS.map((d) => lineAt(sea, d)) };
}
