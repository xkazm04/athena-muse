// Draws the lines of the map on one canvas under its words: strands, the woven ring, and the light that runs along
// them. Colours come from the page's own tokens. Nothing here is the only sign of anything: what a line says is said
// in words too, where it leads and when it is pointed at.

import { BENDS, TRUNK_BENDS, lengthOf, type Thread, type Way } from "./mapLines";
import type { Lens, P } from "./mapPlan";
import type { Lights, Tied, Tier } from "./mapScene";

/** The page's colours, as a canvas takes them. */
export interface Tints {
  ink: string;
  /** What strands are where they leave the ring. */
  root: string;
  bad: string;
  accent: string;
  /** Lines are darker than the ground in daylight, and need a little more of themselves. */
  day: boolean;
}

/** A strand as it is to be seen: standing, the place an answer would go to, what would come there, or what would go;
 *  none is a place kept free that says nothing now. */
export type Mood = "plain" | "bud" | "ghost" | "gone" | "none";

export interface Drawn {
  id: string;
  at: number;
  way: Way;
  tint: string;
  tier: Tier;
  draft: boolean;
  folded: boolean;
  mood: Mood;
  /** A sign stands where it ends: the line leaves it free, to this side. */
  sign: 0 | 1 | -1;
  /** 0 to 1: how much of it has grown, and how much of it is there. */
  grown: number;
  seen: number;
}

export interface Bead {
  at: P;
  tint: string;
  draft: boolean;
  empty: boolean;
  seen: number;
  /** A sign stands there in its place, or nothing is there now. */
  as?: "sign" | "none";
}

export interface Picture {
  lens: Lens;
  strands: readonly Drawn[];
  threads: readonly Thread[];
  /** 0 to 1: how much of the threads is there. */
  woven: number;
  lit: Lights | null;
  /** Seconds since the light was lit; null when it stands still. */
  since: number | null;
  /** 0 to 1: how far the ring gives way to what is read in the middle. */
  open: number;
  beads: readonly Bead[];
}

const TAU = Math.PI * 2;
/** Seconds the light takes along one strand. */
const RUN = 0.55;
const farthest = (lit: Lights): number => {
  let far = 0;
  for (const t of lit.ties.values()) if (t.how !== "with") far = Math.max(far, t.step);
  return far;
};
/** Seconds until it goes on from one to the next: all of it in under two. */
export const strideOf = (lit: Lights): number => Math.min(0.34, 1.35 / Math.max(1, farthest(lit)));
/** Seconds until the light has reached everything. */
export const lasts = (lit: Lights): number => (farthest(lit) ? strideOf(lit) * farthest(lit) + RUN + 0.15 : 0);
const WIDTH = [1, 1.5, 2.3] as const;

export function paint(g: CanvasRenderingContext2D, pic: Picture, tints: Tints): void {
  const { lit, since } = pic;
  const strands = pic.strands.filter((d) => d.mood !== "none");
  const dim = lit ? 0.26 : 1;
  const stride = lit ? strideOf(lit) : 0;
  const isLit = (d: Drawn) => !!lit && (lit.from.has(d.id) || lit.ties.has(d.id));
  g.lineCap = "round";
  g.lineJoin = "round";
  ring(g, pic, tints);
  threads(g, pic, tints, stride);
  if (pic.open < 1) clear(g, pic.lens);
  for (const d of strands) if (!isLit(d)) strand(g, d, tints, d.mood === "plain" ? dim : 1);
  if (lit) {
    // the farthest first, so that what is tied directly lies on top
    const those = strands.filter(isLit).sort((a, b) => (lit.ties.get(b.id)?.step ?? 0) - (lit.ties.get(a.id)?.step ?? 0));
    for (const d of those) bright(g, d, tints, lit.ties.get(d.id) ?? null, since, stride);
  }
  // where a sign stands, no line runs under it
  g.globalCompositeOperation = "destination-out";
  g.globalAlpha = 1;
  for (const d of strands) {
    if (!d.sign || d.seen <= 0) continue;
    g.beginPath();
    g.arc(d.way[d.way.length - 2]! - d.sign * 2, d.way[d.way.length - 1]!, 7.5, 0, TAU);
    g.fill();
  }
  for (const b of pic.beads) {
    if (b.as === "none") continue;
    g.globalAlpha = b.seen;
    g.beginPath();
    g.arc(b.at.x, b.at.y, b.as ? 8 : 4.6, 0, TAU);
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
  for (const b of pic.beads) if (!b.as) bead(g, b, tints, dim);
  g.globalAlpha = 1;
}

/** The ring itself: a fine line, dashed as long as nothing hangs on it. */
function ring(g: CanvasRenderingContext2D, { lens, strands, open }: Picture, tints: Tints): void {
  if (open >= 1) return;
  g.strokeStyle = tints.ink;
  g.globalAlpha = (tints.day ? 0.3 : 0.24) * (1 - open);
  g.lineWidth = 1;
  g.setLineDash(strands.some((s) => s.mood === "plain") ? [] : [4, 6]);
  g.beginPath();
  g.ellipse(lens.x, lens.y, lens.rx, lens.ry, 0, 0, TAU);
  g.stroke();
  g.setLineDash([]);
}

/** Threads fade where the words of the middle stand. */
function clear(g: CanvasRenderingContext2D, { x, y, rx, ry }: Lens): void {
  const soft = g.createRadialGradient(0, 0, ry * 0.6, 0, 0, ry * 0.92);
  soft.addColorStop(0, "rgba(0, 0, 0, 1)");
  soft.addColorStop(1, "rgba(0, 0, 0, 0)");
  g.save();
  g.translate(x, y);
  g.scale(rx / ry, 1);
  g.globalCompositeOperation = "destination-out";
  g.globalAlpha = 1;
  g.fillStyle = soft;
  g.fillRect(-ry, -ry, ry * 2, ry * 2);
  g.restore();
}

/** The step at which the light goes over a tie: the one after its nearer end; 0 where it does not. */
function crossed(lit: Lights, from: string, to: string): number {
  const over = lit.ties.get(from);
  const under = lit.ties.get(to);
  // out of what falls, to what rests on it
  if (over?.how === "by" && (lit.from.has(to) || under?.how === "with" || (under?.how === "by" && under.step === over.step - 1))) return over.step;
  // and in from what is rested on
  return (lit.from.has(from) || over?.how === "with") && under?.how === "on" ? 1 : 0;
}

function threads(g: CanvasRenderingContext2D, { threads: all, lit, since, open, woven }: Picture, tints: Tints, stride: number): void {
  const there = (1 - open) * woven;
  if (there <= 0) return;
  g.strokeStyle = tints.ink;
  for (const t of all) {
    const step = lit ? crossed(lit, t.from, t.to) : 0;
    const come = step && since !== null ? Math.max(0, Math.min(1, (since - stride * (step - 0.6)) / 0.25)) : step ? 1 : 0;
    const rest = (tints.day ? 0.22 : 0.19) * (lit ? 0.35 : 1);
    g.globalAlpha = (rest + ((step > 1 ? 0.6 : 0.95) - rest) * come) * there;
    g.lineWidth = 0.9 + 0.7 * come;
    g.beginPath();
    g.moveTo(t.way[0]!, t.way[1]!);
    for (let i = 2; i < t.way.length; i += 2) g.lineTo(t.way[i]!, t.way[i + 1]!);
    g.stroke();
  }
}

function trace(g: CanvasRenderingContext2D, w: Way, from = 0, to: number = BENDS): void {
  g.beginPath();
  g.moveTo(w[from * 6]!, w[from * 6 + 1]!);
  for (let i = 2 + from * 6; i < 2 + to * 6; i += 6) {
    // the last bends of a short way stand still at its end
    if (w[i + 4] === w[i - 2] && w[i + 5] === w[i - 1] && w[i] === w[i + 4]) continue;
    g.bezierCurveTo(w[i]!, w[i + 1]!, w[i + 2]!, w[i + 3]!, w[i + 4]!, w[i + 5]!);
  }
}

/** Draws a way that comes out of the middle's ink into the colour of its branch by the time it is there. `dash`: its
 *  pattern, which goes on from the one part into the other. */
function fading(g: CanvasRenderingContext2D, w: Way, from: string, to: string, dash: readonly number[] = []): void {
  const hub = TRUNK_BENDS * 6;
  if (dash.length) g.setLineDash(dash as number[]);
  if (from === to) {
    g.strokeStyle = to;
    trace(g, w);
    g.stroke();
  } else {
    const line = g.createLinearGradient(w[0]!, w[1]!, w[hub]!, w[hub + 1]!);
    line.addColorStop(0, from);
    line.addColorStop(0.85, to);
    g.strokeStyle = line;
    trace(g, w, 0, TRUNK_BENDS);
    g.stroke();
    g.strokeStyle = to;
    if (dash.length) g.lineDashOffset = lengthOf(w, TRUNK_BENDS);
    trace(g, w, TRUNK_BENDS);
    g.stroke();
    g.lineDashOffset = 0;
  }
  if (dash.length) g.setLineDash([]);
}

function strand(g: CanvasRenderingContext2D, d: Drawn, tints: Tints, dim: number): void {
  const { way, tint, tier, draft, folded, mood, grown, seen } = d;
  if (grown <= 0 || seen <= 0) return;
  const kept = mood === "bud" || mood === "ghost";
  g.lineWidth = kept ? 1.4 : WIDTH[tier] * (folded ? 0.8 : 1);
  g.globalAlpha = (kept ? (mood === "ghost" ? 0.95 : 0.6) : (tints.day ? 0.66 : 0.55) * (tier ? 1.25 : 1) * (draft ? 0.75 : 1) * (folded ? 0.62 : 1) * (mood === "gone" ? 0.5 : 1)) * dim * seen;
  const long = grown < 1 ? lengthOf(way) : 0;
  const dash = grown < 1 ? [long * grown, long * 2] : kept ? (mood === "ghost" ? [5, 3] : [2, 4]) : draft || mood === "gone" ? [3, 4] : [];
  fading(g, way, kept ? tints.accent : tints.root, kept ? tints.accent : tint, dash);
  if (grown > 0 && grown < 1) spark(g, way, grown, kept ? tints.accent : tints.day ? tint : tints.ink);
}

/** The bright end of a strand that grows: light in the dark, and by day its branch's own colour. */
function spark(g: CanvasRenderingContext2D, way: Way, grown: number, colour: string): void {
  const long = lengthOf(way);
  g.strokeStyle = colour;
  g.globalAlpha = 0.95;
  g.lineWidth = 2.4;
  const tail = Math.min(26, long * grown);
  g.setLineDash([tail, long * 2]);
  g.lineDashOffset = tail - long * grown;
  trace(g, way);
  g.stroke();
  g.setLineDash([]);
  g.lineDashOffset = 0;
}

/** `tied`: null for what the light goes out from. */
function bright(g: CanvasRenderingContext2D, d: Drawn, tints: Tints, tied: Tied | null, since: number | null, stride: number): void {
  const { way, tint, seen, grown } = d;
  if (seen <= 0 || grown < 1) return strand(g, d, tints, 1);
  const { how, step } = tied ?? { how: null, step: 0 };
  // it is dark until the light has come to it
  const local = since === null || how === "with" ? Infinity : since - (how === "by" ? stride * (step - 0.45) : 0);
  if (local < 0) return strand(g, d, tints, 0.26);
  const here = Math.min(1, local / 0.25);
  const far = how === "by" && step > 1;
  const strong = seen * here;
  g.strokeStyle = how === "clash" ? tints.bad : tint;
  g.globalAlpha = (far ? 0.12 : 0.24) * strong;
  g.lineWidth = how ? 6 : 8;
  trace(g, way);
  g.stroke();
  g.globalAlpha = (far ? 0.85 : 0.95) * strong;
  g.lineWidth = (how ? 1.5 : 2.4) * (d.mood === "ghost" ? 0.8 : 1);
  const [from, to] = how === "clash" ? [tints.bad, tints.bad] : far ? [tints.root, tint] : [tints.ink, tints.ink];
  fading(g, way, from, to, how === "on" ? [7, 4] : d.mood === "gone" ? [3, 4] : []);
  if (how === "with" || local > RUN) return;
  // the light runs the way things fall: in from what it goes out from, out to what rests on that
  const t = local / RUN;
  const long = lengthOf(way);
  const at = how === "by" ? t : 1 - t;
  g.strokeStyle = tints.day ? tint : tints.ink;
  g.globalAlpha = seen * Math.sin(Math.PI * t);
  g.lineWidth = 4;
  g.setLineDash([26, long * 2]);
  g.lineDashOffset = 13 - at * long;
  trace(g, way);
  g.stroke();
  g.setLineDash([]);
  g.lineDashOffset = 0;
}

function bead(g: CanvasRenderingContext2D, { at, tint, draft, empty, seen }: Bead, tints: Tints, dim: number): void {
  if (seen <= 0) return;
  g.beginPath();
  g.arc(at.x, at.y, 4.4, 0, TAU);
  g.globalAlpha = (draft ? 0.6 : 1) * (0.45 + 0.55 * dim) * seen;
  g.strokeStyle = empty ? tints.accent : tint;
  g.lineWidth = 1.6;
  if (empty) g.setLineDash([2, 2.2]);
  g.stroke();
  g.setLineDash([]);
}
