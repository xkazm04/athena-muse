// The shapes of what was used (ADR NEXT-sp). A subscription is a supply: it begins full, sinks as it is used, and is full
// again when it starts again; its light is what is left. A key is a bill: it begins with nothing and grows. Arithmetic
// only: px in, paths out.

import type { HalfKey, Point, Span } from "./model";

export type XY = readonly [number, number];
export interface Scale {
  /** Px of a moment, whichever way the page is read. */
  x(at: number): number;
  /** Px of a share that is used. */
  y(used: number): number;
  /** Px of the ground the light stands on. */
  floor: number;
}

const n1 = (v: number) => Math.round(v * 10) / 10;

/** Px between two points that are drawn; more of them say nothing more. */
const APART = 5;

export function thinned(points: readonly XY[]): XY[] {
  const out: XY[] = [];
  points.forEach((p, i) => {
    const last = out[out.length - 1];
    if (!last || i === points.length - 1 || Math.abs(p[0] - last[0]) >= APART) out.push(p);
  });
  return out;
}

/** A line through the points without corners: it passes the middle of each stretch, and both ends. */
export function soft(points: readonly XY[], begin = "M"): string {
  const p = thinned(points);
  if (!p.length) return "";
  let d = `${begin}${n1(p[0]![0])} ${n1(p[0]![1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b] = [p[i]!, p[i + 1]!];
    d += `Q${n1(a[0])} ${n1(a[1])} ${n1((a[0] + b[0]) / 2)} ${n1((a[1] + b[1]) / 2)}`;
  }
  const last = p[p.length - 1]!;
  return p.length > 1 ? `${d}L${n1(last[0])} ${n1(last[1])}` : d;
}

export interface Hill {
  /** The crest where it was read, and where it was not (from its beginning to the first reading, and after the last). */
  crest: string;
  unread: string;
  body: string;
  /** Est. */
  ahead: string;
  aheadBody: string;
}

/** What a share of a subscription, or of a key's month, stands at between a ground and so much room over it. */
export const heightOf = (half: HalfKey, ground: number, room: number) => (used: number): number => ground - (half === "plan" ? 1 - used : used) * room;

/** The first reading may come this late in a window, as a share, and the way to it still counts as read. */
const EARLY = 0.12;

export function hillOf(span: Span, { x, y, floor }: Scale): Hill {
  const at = (p: Point): XY => [x(p.at), y(p.used)];
  const start: Point = { at: span.from, used: 0 };
  const [first, last] = [span.read[0], span.read[span.read.length - 1]];
  if (!first || !last) return { crest: "", unread: "", body: "", ahead: "", aheadBody: "" };
  const late = first.at - span.from > EARLY * (span.to - span.from);
  const read = (late ? span.read : [start, ...span.read]).map(at);
  const end: Point = { at: span.to, used: last.used };
  let unread = late ? soft([at(start), at(first)]) : "";
  if (!span.now && span.to - last.at > 0) unread += soft([at(last), at(end)]);
  const whole = [at(start), ...span.read.map(at), ...(span.now ? [] : [at(end)])];
  const close = (from: XY, to: XY) => `L${n1(to[0])} ${n1(floor)}L${n1(from[0])} ${n1(floor)}Z`;
  const ahead = span.ahead.length ? [at(last), ...span.ahead.map(at)] : [];
  return {
    crest: soft(read),
    unread,
    body: soft(whole) + close(whole[0]!, whole[whole.length - 1]!),
    ahead: ahead.map((p, i) => `${i ? "L" : "M"}${n1(p[0])} ${n1(p[1])}`).join(""),
    aheadBody: ahead.length ? ahead.map((p, i) => `${i ? "L" : "M"}${n1(p[0])} ${n1(p[1])}`).join("") + close(ahead[0]!, ahead[ahead.length - 1]!) : "",
  };
}
