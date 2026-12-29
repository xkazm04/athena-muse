// What is drawn of an account, on its lane and when it is opened whole (ADR NEXT-sp).

import { useMemo } from "react";
import type { UsageWay, UsageWindow } from "../../../lib/contract";
import { hereOn, monthOf } from "../../around/model";
import { monthSpan, type Span, sourceOf, spansOf } from "./model";
import { daysBack, limitFor, type ScaleKey } from "./lanes";
import { HISTORY_DAYS, loadReadings, reaches, readingsOf, useWatch } from "./store";

/** Asks for as much of the past as a lane shows at a scale. */
export function readLane(way: UsageWay, scale: ScaleKey): void {
  const [source, limit] = [sourceOf(way), limitFor(way, scale)];
  if (source && limit) void loadReadings(source, limit.id, daysBack(scale, limit), limit.read_at);
}

/** The limit an account opens with. */
export const chosenOf = (way: UsageWay): string | undefined => way.first ?? way.windows[way.windows.length - 1]?.id;

/** Asks for all that is kept of one limit: whole, an account shows its last windows, however long ago they were. */
export function readWhole(way: UsageWay, limit: UsageWindow | undefined): void {
  const source = sourceOf(way);
  if (source && limit) void loadReadings(source, limit.id, HISTORY_DAYS, limit.read_at);
}

/** The windows of what is drawn of an account: those of one limit, or a key's month. */
export function useSpans(way: UsageWay, limit: UsageWindow | undefined, now: number): Span[] {
  const known = useWatch((s) => readingsOf(s.readings, sourceOf(way), limit?.id));
  const ledger = useWatch((s) => (way.kind === "key" ? s.ledger : null));
  return useMemo<Span[]>(() => {
    if (way.kind === "plan") return limit ? spansOf(limit, known ?? [], now) : [];
    const { from } = monthOf(way.spent!.month);
    const calls = ledger && hereOn(way) && reaches(ledger, from) ? ledger.rows.filter((r) => r.engine === way.engine && Date.parse(r.ts) >= from).map((r) => ({ at: Date.parse(r.ts), usd: r.cost_usd ?? 0 })).reverse() : null;
    const span = monthSpan(way, calls, now);
    return span ? [span] : [];
  }, [way, limit, known, ledger, now]);
}
