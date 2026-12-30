// The land on its canvas: lines, names and branches, between two scenes. The words that are read at length stand over it as
// elements of the page.

import type { Shape } from "./shape";
import { AGAIN, SMALL, TYPE, type Letters, type Level } from "./lay";
import type { Scene, Spot } from "./settle";
import type { Line, Vein } from "./veins";

export interface Colors {
  bg: string;
  ink: string;
  dim: string;
  faint: string;
  cool: string;
  hot: string;
  you: string;
  bad: string;
  her: string;
  font: string;
  day: boolean;
  /** By area: its line, and its name. */
  areas: ReadonlyMap<number, { line: string; hot: string; name: string }>;
}
export const fontOf = (level: Level, strong: boolean, scale: number, face: string): string => `${level === 3 ? 520 : strong ? 570 : 430} ${(TYPE[level === 0 ? 1 : level].size * scale).toFixed(2)}px ${face}`;

export interface Beam {
  lines: readonly Line[];
  color: string;
  wide: number;
  alpha: number;
  dash?: readonly number[];
}
export interface Frame {
  shape: Shape;
  letters: Letters;
  colors: Colors;
  wide: number;
  high: number;
  flip: boolean;
  from: Scene | null;
  to: Scene;
  /** How far from the one to the other, 0 to 1. */
  t: number;
  veins: Path2D[];
  veinAreas: readonly { area: number; wide: number }[];
  /** How far the lights have come, in pixels along their way. */
  run: number;
  beams: readonly Beam[];
  /** Those of the land that are bright although the rest has sunk. */
  bright: ReadonlyMap<number, string>;
  /** Those drawn as elements over the land, and how far the light has to come first. */
  over: ReadonlyMap<number, number>;
  /** Beside the name of an area: how much it holds, or how much of it is touched. */
  counts: ReadonlyMap<number, { words: string; short: string; hot: boolean }>;
  hover: number;
  cursor: number;
  at: number;
}

export function pathOf(line: Line, path: Path2D, corner = 8): Path2D {
  line.forEach((p, i) => {
    if (i === 0) return path.moveTo(p[0], p[1]);
    const next = line[i + 1];
    if (!next) return path.lineTo(p[0], p[1]);
    const before = line[i - 1]!;
    const r = Math.min(corner, (Math.abs(p[0] - before[0]) + Math.abs(p[1] - before[1])) / 2, (Math.abs(next[0] - p[0]) + Math.abs(next[1] - p[1])) / 2);
    path.arcTo(p[0], p[1], next[0], next[1], r);
  });
  return path;
}
/** Branches of one colour and strength in one stroke. */
export function veinPaths(veins: readonly Vein[]): { paths: Path2D[]; of: { area: number; wide: number }[] } {
  const by = new Map<string, { path: Path2D; area: number; wide: number }>();
  for (const v of veins) {
    const key = `${v.area}|${v.wide.toFixed(1)}`;
    const had = by.get(key) ?? { path: new Path2D(), area: v.area, wide: v.wide };
    pathOf(v.line, had.path, v.wide > 1 ? 9 : 5);
    by.set(key, had);
  }
  return { paths: [...by.values()].map((v) => v.path), of: [...by.values()].map(({ area, wide }) => ({ area, wide })) };
}

const ease = (t: number): number => 1 - Math.pow(1 - t, 3);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export interface Seen {
  x: number;
  y: number;
  w: number;
  /** As words, and as a line: how much of each is seen. */
  words: number;
  line: number;
  spot: Spot;
}
/** Where a place is right now, between two scenes. */
export function seenAt(from: Scene | null, to: Scene, i: number, t: number): Seen | null {
  const [a, b] = [from?.spots[i], to.spots[i]];
  const e = ease(t);
  const s = b ?? a;
  if (!s || (!b && t >= 1)) return null;
  const word = (p: Spot | undefined): number => (p && p.level > 0 ? 1 : 0);
  const bar = (p: Spot | undefined): number => (p && p.level === 0 ? 1 : 0);
  const p = a ?? s;
  const q = b ?? s;
  return { x: mix(p.x, q.x, e), y: mix(p.y, q.y, e), w: mix(p.w, q.w, e), words: mix(word(a), word(b), e), line: mix(bar(a), bar(b), e), spot: (b && b.level > 0 ? b : a && a.level > 0 ? a : s) };
}

export function paint(ctx: CanvasRenderingContext2D, f: Frame): void {
  const { shape, letters, colors: c, wide, high, flip, from, to, t } = f;
  const k = letters.scale;
  ctx.clearRect(0, 0, wide, high);
  const e = ease(t);
  const sunk = mix(from?.sunk ? 1 : 0, to.sunk ? 1 : 0, from ? e : 1);
  const X = (x: number, w: number): number => (flip ? wide - x - w : x);

  ctx.save();
  if (flip) ctx.setTransform(ctx.getTransform().multiply(new DOMMatrix([-1, 0, 0, 1, wide, 0])));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  f.veins.forEach((p, n) => {
    const v = f.veinAreas[n]!;
    ctx.strokeStyle = c.areas.get(v.area)?.line ?? c.cool;
    if (!c.day && v.wide > 1.25) {
      ctx.globalAlpha = 0.12 * mix(1, 0.5, sunk) * (from ? e : 1);
      ctx.lineWidth = v.wide * 4.4;
      ctx.stroke(p);
    }
    ctx.globalAlpha = (v.wide > 1.25 ? 0.95 : v.wide > 1 ? 0.6 : 0.36) * mix(1, 0.5, sunk) * (from ? mix(0.35, 1, e) : 1);
    ctx.lineWidth = v.wide;
    ctx.stroke(p);
  });
  // the light that runs along them
  for (const b of f.beams) {
    ctx.strokeStyle = b.color;
    for (const pass of c.day || (f.beams.length > 6 && b.wide < 1.5) ? [0] : [1, 0]) {
      ctx.globalAlpha = b.alpha * (pass ? 0.09 : 1);
      ctx.lineWidth = b.wide * (pass ? 5 : 1);
      let gone = 0;
      for (const line of b.lines) {
        const long = line.reduce((s, p, i) => (i ? s + Math.abs(p[0] - line[i - 1]![0]) + Math.abs(p[1] - line[i - 1]![1]) : 0), 0);
        const left = f.run - gone;
        gone += long;
        if (left <= 0) break;
        ctx.setLineDash(left < long ? [left, 1e5] : b.dash ? [...b.dash] : []);
        ctx.stroke(pathOf(line, new Path2D()));
      }
    }
  }
  ctx.setLineDash([]);

  // every place that stands as a line
  const names: [number, Seen][] = [];
  const waits: [number, number, number, number][] = [];
  for (let i = 0; i < shape.nodes.length; i++) {
    const s = seenAt(from, to, i, t);
    if (!s) continue;
    if (s.words > 0.01) names.push([i, s]);
    if (s.line < 0.01) continue;
    const n = shape.nodes[i]!;
    const state = n.place.state;
    const near = i === f.hover || i === f.cursor;
    const lit = f.bright.get(i);
    const tight = s.spot.tight;
    const h = (n.kids.length ? 2.6 : 2) * k * Math.max(0.55, tight);
    // a name that has sunk lies where its words were
    const y = s.y + 1.5;
    ctx.globalAlpha = s.line * (near || lit ? 1 : mix(state === "kept" ? 0.86 : state === "open" ? 1 : state === "draft" ? 0.5 : 0.34, state === "kept" ? 0.36 : 0.22, sunk));
    ctx.fillStyle = near ? c.hot : (lit ?? (state === "open" && sunk < 0.5 ? c.you : (c.areas.get(n.area)?.line ?? c.cool)));
    if (state === "empty" && !near && !lit) for (let x = 0; x < s.w; x += 5 * k) ctx.fillRect(s.x + x, y, 2 * k, Math.max(1.2, h * 0.75));
    else ctx.fillRect(s.x, y, s.w, near || lit ? h + 1 : h);
    if (state === "open" && !c.day && sunk < 0.5) waits.push([s.x, y, s.w, h]);
  }
  ctx.fillStyle = c.you;
  ctx.globalAlpha = 0.1 * (1 - sunk);
  for (const [x, y, w, h] of waits) ctx.fillRect(x - 2.5, y - 2.5, w + 5, h + 5);
  ctx.restore();

  // every place that stands as its name
  // from right to left each piece keeps its own way of reading
  const write = (words: string, x: number, y: number): void => ctx.fillText(flip ? `\u2068${words}\u2069` : words, x, y);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = flip ? "right" : "left";
  ctx.direction = flip ? "rtl" : "ltr";
  let font = "";
  to.laid.cols.forEach((col, n) => {
    if (!col.again) return;
    ctx.font = font = fontOf(1, false, k, c.font);
    ctx.fillStyle = c.dim;
    ctx.globalAlpha = mix(0.75, 0.3, sunk) * (from ? e : 1);
    write(col.again, flip ? wide - col.x : col.x, to.tops[n]! - (AGAIN - 14) * k);
  });
  for (const [i, s] of names) {
    // it stands on the land until the light is there
    const come = f.over.get(i);
    const left = come === undefined ? 1 : f.run >= come ? 0 : 1;
    if (left === 0 && t >= 1) continue;
    const n = shape.nodes[i]!;
    const level = s.spot.level as 1 | 2 | 3;
    const strong = level === 2 && n.kids.length > 0;
    const want = fontOf(level, strong, k * (s.spot.small ? SMALL.size / TYPE[3].size : 1), c.font);
    if (want !== font) ctx.font = font = want;
    const near = i === f.hover || i === f.cursor;
    const lit = f.bright.get(i);
    const open = n.place.state === "open";
    const dim = level === 3 ? mix(1, 0.72, sunk) : mix(1, 0.42, sunk);
    ctx.globalAlpha = s.words * (near || lit ? 1 : dim) * (left === 0 ? 1 - e : 1);
    ctx.fillStyle = near ? c.hot : (lit ?? (level === 3 ? (c.areas.get(n.area)?.name ?? c.hot) : open && sunk < 0.5 ? c.you : level === 2 ? c.ink : n.place.state === "empty" ? c.faint : c.dim));
    const type = s.spot.small ? SMALL : TYPE[level];
    const base = type.line * k * 0.5 + type.size * k * 0.35;
    const x = flip ? X(s.x, 0) : s.x;
    s.spot.words.forEach((w, l) => write(w, x, s.y + base + l * type.line * k));
    const count = level === 3 ? f.counts.get(i) : undefined;
    if (count) {
      const from = ctx.measureText(s.spot.words[s.spot.words.length - 1]!).width + 12 * k;
      ctx.font = font = fontOf(1, false, k, c.font);
      const says = [count.words, count.short].find((w) => from + ctx.measureText(w).width <= (s.spot.room ?? 0));
      if (says) {
        ctx.fillStyle = count.hot ? c.hot : c.dim;
        ctx.globalAlpha = s.words * (count.hot ? 1 : mix(0.9, 0.6, sunk));
        write(says, flip ? x - from : x + from, s.y + base + (s.spot.words.length - 1) * type.line * k);
      }
    }
    if (s.spot.about?.length) {
      const y = s.y + s.spot.words.length * type.line * k + 4;
      ctx.font = font = fontOf(1, false, k, c.font);
      ctx.fillStyle = c.dim;
      ctx.globalAlpha *= 0.82;
      s.spot.about.forEach((w, l) => write(w, x, y + (TYPE[1].line * 0.5 + TYPE[1].size * 0.35 + l * TYPE[1].line) * k));
    }
    if (i === f.cursor) ctx.fillRect(X(s.x, s.w), s.y + type.line * k * s.spot.words.length + 1, s.w, 2);
  }
  // where the person stands on the map
  const here = seenAt(from, to, f.at, t);
  if (here && here.spot.level !== 3) {
    const y = here.y + (here.words > 0.5 ? (TYPE[here.spot.level as 1 | 2]?.line ?? 0) * k * 0.5 : 2);
    const x = flip ? wide - here.x + 11 * k : here.x - 11 * k;
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.bg;
    ctx.strokeStyle = c.hot;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5 * k, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = c.hot;
    ctx.arc(x, y, 1.8 * k, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
