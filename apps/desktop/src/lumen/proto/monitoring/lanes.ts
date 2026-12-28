// The one axis of time under all the lanes (ADR NEXT-sp): now stands under her in the middle, what was used lies on one
// side and what is to come on the other. Arithmetic only.

import type { UsageWay, UsageWindow } from "../../../lib/contract";
import { firstOf } from "../../around/model";
import type { Stand } from "../../her/scene";
import { frameOf, poseFor } from "../../home/poses";
import { OVAL } from "../../meeting/stage/camera";
import { DAY, HOUR } from "./model";

export type ScaleKey = "day" | "week" | "month";
export const SCALES: readonly ScaleKey[] = ["day", "week", "month"];
/** So much of what is to come is shown: a little more than the longest limit of its kind. */
const AHEAD: Record<ScaleKey, number> = { day: 26 * HOUR, week: 7.3 * DAY, month: 32 * DAY };
const TICK: Record<ScaleKey, number> = { day: 6 * HOUR, week: DAY, month: 7 * DAY };

export interface Axis {
  from: number;
  to: number;
  /** Px where the lanes begin, where now is, and where they end, read from the page's own side. */
  left: number;
  now: number;
  right: number;
  /** Px of a ms. */
  per: number;
  x(at: number): number;
}

export function axisOf(scale: ScaleKey, now: number, left: number, mid: number, right: number): Axis {
  const per = (right - mid) / AHEAD[scale];
  return { from: now - (mid - left) / per, to: now + AHEAD[scale], left, now: mid, right, per, x: (at) => Math.min(right, Math.max(left, mid + (at - now) * per)) };
}

/** In a low window with much to say she stands smaller than at Home: the line lies at `ly`, and now under her at `x`
 *  (home/poses.ts has the same measures for its own three places). */
export function standAt(x: number, ly: number, w: number, h: number): Stand {
  const ry = Math.min((ly - frameOf(h).bar + 8) / TALL, w * 0.1);
  const line = ly / h;
  const her = {
    ...poseFor("far", w, h).her,
    eyeX: x / w,
    eyeY: (ly - ry * 1.12) / h,
    zoom: (Math.min(h, w / 1.12) * OVAL.ry) / ry,
    near: Math.max(0.4, Math.min(1.6, (TALL * ry) / ly)),
    cutA: line - 0.004,
    cutB: line - 0.075,
  };
  return { line, her };
}
/** So many times half the oval around her is she high, and so many times it reaches to either side. */
export const TALL = 2.355;
export const BESIDE = 1.35;

/** Px a mark wants to have its name under it. */
const NAMED = 58;

/** The marks that have room for their name. With little of it a week names its Mondays, and a day its midnights. */
export function namedOf(scale: ScaleKey, axis: Axis): number[] {
  const marks = marksOf(scale, axis);
  if (TICK[scale] * axis.per >= NAMED) return marks;
  return marks.filter((at) => {
    const d = new Date(at);
    return scale === "day" ? d.getHours() === 0 : scale === "week" ? d.getDay() === 1 : d.getDate() <= 7;
  });
}

/** Where a day begins, a quarter of a day, or a Monday. */
export function marksOf(scale: ScaleKey, { from, to }: Axis): number[] {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  if (scale === "month") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const out: number[] = [];
  // by the calendar and not by adding hours: a day is not always as long as the last
  for (let i = 0; i < 60 && d.getTime() < to; i++) {
    if (d.getTime() > from) out.push(d.getTime());
    if (scale === "day") d.setHours(d.getHours() + TICK.day / HOUR);
    else d.setDate(d.getDate() + TICK[scale] / DAY);
  }
  return out;
}

/** The limit a lane tells of: over a day the shortest, over a week or a month the longest; where one has run out or
 *  will, that one. */
export function limitFor(way: UsageWay, scale: ScaleKey): UsageWindow | undefined {
  if (way.room === "out" || way.room === "low") return firstOf(way);
  const whole = way.windows.filter((w) => !w.id.startsWith("week:"));
  const by = [...(whole.length ? whole : way.windows)].sort((a, b) => (a.length_s ?? 0) - (b.length_s ?? 0));
  return scale === "day" ? by[0] : by[by.length - 1];
}
