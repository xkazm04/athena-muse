// What is drawn of an account, on its lane and when it is opened whole (ADR NEXT-sp).

import { useMemo } from "react";
import type { UsageWay, UsageWindow } from "../../../lib/contract";
import { hereOn, monthOf } from "../../around/model";
import { monthSpan, type Span, sourceOf, spansOf } from "./model";
import { reaches, readingsOf, useWatch } from "./store";

/** The windows of what is drawn of an account: those of one limit, or a key's month. */
export function useSpans(way: UsageWay, limit: UsageWindow | undefined, now: number): Span[] {
  const { readings, ledger } = useWatch();
  const known = readingsOf(readings, sourceOf(way), limit?.id);
  return useMemo<Span[]>(() => {
    if (way.kind === "plan") return limit ? spansOf(limit, known ?? [], now) : [];
    const { from } = monthOf(way.spent!.month);
    const calls = ledger && hereOn(way) && reaches(ledger, from) ? ledger.rows.filter((r) => r.engine === way.engine && Date.parse(r.ts) >= from).map((r) => ({ at: Date.parse(r.ts), usd: r.cost_usd ?? 0 })).reverse() : null;
    const span = monthSpan(way, calls, now);
    return span ? [span] : [];
  }, [way, limit, known, ledger, now]);
}
