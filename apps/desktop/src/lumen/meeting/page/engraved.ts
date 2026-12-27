// The pictures the lines of the ground rise into, small enough for a card: the same heights, the same light from the
// left, and as few lines as a hand would cut. A line is thick where light falls on it, and on paper where shade does.

import { ASPECT, DRAWINGS, pointOf, type Drawn, type ReliefPoint } from "../stage/reliefs";
import { clamp } from "../stage/springs";

/** So high it is drawn, in points of its own; the card says how high it stands. */
export const HIGH = 88;
const WIDE = HIGH * ASPECT;
/** So many lines there are, and so many steps along each. */
const LINES = 29;
const GAP = HIGH / LINES;
const STEPS = 200;
/** How far a height bends a line, the thinnest and the thickest of them in shares of a gap: as in stage/shaders.ts. */
const BENDS = 0.62;
const THIN = 0.16;
const THICK = 0.68;
/** Less of a point than this is nothing at this size. */
const THERE = 0.18;
/** The heights are worked out at so many places, and read between them. */
const COLUMNS = 170;
const ROWS = 104;

const unit = (x: number, y: number, z: number): readonly [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
const LIGHT = unit(-0.55, 0.55, 0.72);
const HALFWAY = unit(LIGHT[0], LIGHT[1], LIGHT[2] + 1);

export interface Engraving {
  /** Where the drawing begins from the left, and how wide it is. */
  from: number;
  wide: number;
  /** Its lines, and those of the one thing in it that is the person's own; by night, and as ink on paper. */
  night: { lines: string; yours: string };
  paper: { lines: string; yours: string };
}

/** The picture at a point: x from -ASPECT to ASPECT, y from -1 to 1. `k`: height, there, bright, yours. */
type Look = (x: number, y: number, k: 0 | 1 | 2 | 3) => number;

function look(of: Drawn): Look {
  const at = pointOf(of);
  const grid = new Float32Array(COLUMNS * ROWS * 4);
  const out: ReliefPoint = [0, 0, 0, 0];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLUMNS; c++) {
      out[0] = out[1] = out[2] = out[3] = 0;
      at(((c / (COLUMNS - 1)) * 2 - 1) * ASPECT, (r / (ROWS - 1)) * 2 - 1, out, c, r);
      grid.set(out, (r * COLUMNS + c) * 4);
    }
  return (x, y, k) => {
    const [c, r] = [clamp((x / ASPECT + 1) / 2) * (COLUMNS - 1), clamp((y + 1) / 2) * (ROWS - 1)];
    const [c0, r0] = [Math.min(COLUMNS - 2, Math.floor(c)), Math.min(ROWS - 2, Math.floor(r))];
    const [a, b] = [c - c0, r - r0];
    const g = (dc: 0 | 1, dr: 0 | 1) => grid[((r0 + dr) * COLUMNS + c0 + dc) * 4 + k]!;
    return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b;
  };
}

interface Point {
  x: number;
  y: number;
  bright: number;
  there: number;
}
/** Half the width of a line at a point. */
const half = (p: Point, ink: boolean): number => (GAP * (THIN + (THICK - THIN) * (ink ? 1 - p.bright : p.bright)) * Math.min(1, p.there * 1.3)) / 2;

/** A point that lies between its neighbours as they would draw it says nothing. */
const NOTHING = 0.06;
function needed(piece: readonly Point[], ink: boolean): Point[] {
  const kept = [piece[0]!];
  for (let i = 1; i < piece.length - 1; i++) {
    const [a, p, b] = [kept[kept.length - 1]!, piece[i]!, piece[i + 1]!];
    const share = (p.x - a.x) / (b.x - a.x);
    const between = (of: (q: Point) => number) => Math.abs(of(a) + (of(b) - of(a)) * share - of(p));
    if (between((q) => q.y) > NOTHING || between((q) => half(q, ink)) > NOTHING / 2) kept.push(p);
  }
  return [...kept, piece[piece.length - 1]!];
}
/** One piece of a line, as wide as it is bright: from the left along its upper edge, and back along the lower one. */
function cut(piece: readonly Point[], ink: boolean): string {
  const all = needed(piece, ink);
  const edge = (side: 1 | -1) => all.map((p) => `${p.x.toFixed(1)} ${(p.y + side * half(p, ink)).toFixed(2)}`);
  return `M${edge(-1).join("L")}L${edge(1).reverse().join("L")}Z`;
}

function engrave(of: Drawn): Engraving {
  const at = look(of);
  const lit = (x: number, y: number): number => {
    const e = 0.02;
    const n = unit((at(x - e, y, 0) - at(x + e, y, 0)) / (2 * e), (at(x, y - e, 0) - at(x, y + e, 0)) / (2 * e), 1);
    const towards = (l: readonly [number, number, number]) => Math.max(0, n[0] * l[0] + n[1] * l[1] + n[2] * l[2]);
    return clamp(0.03 + (0.7 * towards(LIGHT) ** 2 + 0.35 * towards(HALFWAY) ** 24) * at(x, y, 2));
  };
  const out: Engraving = { from: WIDE, wide: 0, night: { lines: "", yours: "" }, paper: { lines: "", yours: "" } };
  let to = 0;
  for (let line = 0; line <= LINES; line++) {
    const level = 1 - (line * GAP * 2) / HIGH;
    let piece: Point[] = [];
    let mine = false;
    const end = () => {
      if (piece.length > 1) {
        const whose = mine ? "yours" : "lines";
        out.night[whose] += cut(piece, false);
        out.paper[whose] += cut(piece, true);
        out.from = Math.min(out.from, piece[0]!.x);
        to = Math.max(to, piece[piece.length - 1]!.x);
      }
      piece = [];
    };
    for (let i = 0; i <= STEPS; i++) {
      const u = (i / STEPS) * 2 * ASPECT - ASPECT;
      // the line runs where its level and the height under it come out even
      let v = level;
      for (let k = 0; k < 4; k++) v = level - BENDS * at(u, v, 0);
      const there = at(u, v, 1);
      const yours = at(u, v, 3) > 0.5;
      if (there < THERE || Math.abs(v) > 1) {
        end();
        continue;
      }
      if (mine !== yours) end();
      mine = yours;
      const light = lit(u, v);
      piece.push({ x: (i / STEPS) * WIDE, y: ((1 - v) / 2) * HIGH, bright: mine ? Math.min(1, light * 0.72 + 0.3) : light, there });
    }
    end();
  }
  out.wide = to - out.from;
  return out;
}

const cuts = new Map<Drawn, Engraving>();
/** Cut once: when it is first seen, or before (`cutAhead`). */
export function engraved(of: Drawn): Engraving {
  let done = cuts.get(of);
  if (!done) cuts.set(of, (done = engrave(of)));
  return done;
}

/** One takes some ten ms, which is a picture of the screen or two. So each is cut in a moment in which nothing goes on,
 *  long before its card comes down. Returns how to leave it. */
export function cutAhead(): () => void {
  if (typeof requestIdleCallback !== "function") return () => {};
  const rest = [...DRAWINGS];
  const next = () => {
    const of = rest.shift();
    if (!of) return;
    engraved(of);
    due = requestIdleCallback(next);
  };
  let due = requestIdleCallback(next);
  return () => cancelIdleCallback(due);
}
