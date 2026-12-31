// How hard this computer worked (ADR 0217): what is read of it, and what is reckoned from a day of minutes. A minute
// nobody wrote down is a gap: it is never drawn nor counted as nothing at work.

import { create } from "zustand";
import * as api from "../../../lib/api";
import type { LoadPoint, LoadView } from "../../../lib/contract";
import { isNoRoute } from "../../../lib/daemon";
import { createMirror } from "../../../lib/mirror";
import { DAY, HOUR } from "./model";
import { follow } from "./store";

export const MINUTE = 60_000;
/** Two minutes further apart than this have a gap between them. */
const APART = 2.5 * MINUTE;
/** Older than this the last minute is not now any more. */
const FRESH = 3 * MINUTE;

/** `none`: this version of the daemon keeps no such record, so nothing is offered. */
type How = "reading" | "ready" | "failed" | "none";
export interface Read {
  view: LoadView | null;
  how: How;
}
/** The last hour, for one line on the page; and the whole day, once somebody looks. */
type Span = "lately" | "day";
const HOURS: Record<Span, number> = { lately: 1, day: DAY / HOUR };
const NOTHING: Record<Span, Read> = { lately: { view: null, how: "reading" }, day: { view: null, how: "reading" } };
export const useLoad = create<Record<Span, Read>>()(() => ({ ...NOTHING }));

const mirrorOf = (span: Span) =>
  createMirror<LoadView>({
    read: async () => api.load(HOURS[span]),
    apply: (view) => view && useLoad.setState({ [span]: { view, how: "ready" } }),
    onFail: (e) => useLoad.setState((s) => ({ [span]: isNoRoute(e) || api.isNotBuilt(e) ? { view: null, how: "none" } : { view: s[span].view, how: "failed" } })),
    now: () => Date.now(),
    rereadMinMs: 5000,
  });
const mirrors: Record<Span, ReturnType<typeof mirrorOf>> = { lately: mirrorOf("lately"), day: mirrorOf("day") };

export const followLoad = (span: Span): (() => void) => follow(mirrors[span]);
/** Read now: somebody asked, or a limit was set anew. Only what is looked at is read. */
export const readLoad = async (): Promise<void> => void (await Promise.all((["lately", "day"] as const).filter((s) => mirrors[s].holders()).map((s) => mirrors[s].refresh())));

/** For tests: as at the start of the window. */
export function resetLoad(): void {
  mirrors.lately.reset();
  mirrors.day.reset();
  useLoad.setState({ ...NOTHING });
}

// ---------- what is reckoned from it ----------

export type Figure = "ram_pct" | "cpu_pct" | "runs";
/** A stretch without a gap, each minute with its value. */
export type Stretch = [at: number, value: number][];

export function stretches(points: readonly LoadPoint[], of: Figure, from: number, to: number): Stretch[] {
  const out: Stretch[] = [];
  let last: number | null = null;
  for (const p of points) {
    const at = Date.parse(p.at);
    const value = p[of];
    if (value === undefined || at < from || at > to) continue;
    if (last === null || at - last > APART) out.push([]);
    out[out.length - 1]!.push([at, value]);
    last = at;
  }
  return out;
}

export interface Sum {
  /** Null where no minute has it. */
  mean: number | null;
  most: number | null;
  /** Minutes at the limit or over it. */
  over: number;
}

export function sumOf(points: readonly LoadPoint[], of: Figure, limit = Infinity): Sum {
  const all = points.flatMap((p) => p[of] ?? []);
  return { mean: all.length ? all.reduce((a, b) => a + b, 0) / all.length : null, most: all.length ? Math.max(...all) : null, over: all.filter((v) => v >= limit).length };
}

export const waitedOf = (points: readonly LoadPoint[]): number => points.filter((p) => p.waited).length;

/** The minute that stands for now; undefined when the last one is too long ago. */
export function nowOf(points: readonly LoadPoint[], now: number): LoadPoint | undefined {
  const last = points[points.length - 1];
  return last && now - Date.parse(last.at) <= FRESH ? last : undefined;
}

/** The minute written down nearest to a moment, when one is near. */
export function pointAt(points: readonly LoadPoint[], at: number): LoadPoint | undefined {
  let found: LoadPoint | undefined;
  let far = APART / 2;
  for (const p of points) {
    const off = Math.abs(Date.parse(p.at) - at);
    if (off <= far) [found, far] = [p, off];
  }
  return found;
}

/** The day by its hours, the newest first; an hour with nothing written down stands there with no points. */
export function hoursOf(points: readonly LoadPoint[], now: number): { from: number; points: LoadPoint[] }[] {
  const last = new Date(now).setMinutes(0, 0, 0);
  const hours = Array.from({ length: 24 }, (_, i) => ({ from: last - i * HOUR, points: [] as LoadPoint[] }));
  for (const p of points) hours[Math.floor((last + HOUR - Date.parse(p.at) - 1) / HOUR)]?.points.push(p);
  return hours;
}
