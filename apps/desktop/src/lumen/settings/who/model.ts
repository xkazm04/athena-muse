// Who does what (ADR 0226): the daemon's rows, one for each activity and model, gathered by activity, sifted by a model
// and sorted by a column. Pure.

import type { Activity, ActivityRow } from "../../../lib/contract";

export type Column = "calls" | "tokens" | "cost" | "wait";
export interface Order {
  by: Column;
  up: boolean;
}
export const MOST_FIRST: Order = { by: "tokens", up: false };

/** What is told of a set of calls: one model's, an activity's, or all of them. */
export interface Sum {
  calls: number;
  tokens: number;
  read: number;
  wrote: number;
  /** Money billed on the person's keys, USD. */
  billed: number;
  onPlan: number;
  onTrial: number;
  free: number;
  /** Billed calls whose price is not known. */
  unpriced: number;
  untold: number;
  failed: number;
  /** How long one takes, ms: the quickest and the slowest of its models; null where none was answered. */
  waits: readonly [number, number] | null;
}
export interface Done {
  activity: Activity;
  sum: Sum;
  models: readonly { key: string; row: ActivityRow; sum: Sum }[];
}

export const keyOf = (r: Pick<ActivityRow, "engine" | "model">): string => `${r.engine} ${r.model}`;

export function sumOf(rows: readonly ActivityRow[]): Sum {
  const all = (of: (r: ActivityRow) => number | undefined) => rows.reduce((n, r) => n + (of(r) ?? 0), 0);
  const ms = rows.flatMap((r) => (r.ms === undefined ? [] : [r.ms]));
  const [read, wrote] = [all((r) => r.input_tokens), all((r) => r.output_tokens)];
  return {
    calls: all((r) => r.took.calls),
    tokens: read + wrote,
    read,
    wrote,
    billed: all((r) => r.took.cost_usd),
    onPlan: all((r) => r.took.plan_calls),
    onTrial: all((r) => r.took.gift_calls),
    free: all((r) => r.took.free_calls),
    unpriced: all((r) => r.took.unpriced),
    untold: all((r) => r.untold),
    failed: all((r) => r.failed),
    waits: ms.length ? [Math.min(...ms), Math.max(...ms)] : null,
  };
}

const valueOf = (s: Sum, by: Column): number => (by === "calls" ? s.calls : by === "tokens" ? s.tokens : by === "cost" ? s.billed : (s.waits?.[1] ?? -1));
/** Of two that are the same the one with more calls stands first, whichever way is up. */
const compare = ({ by, up }: Order) => (a: Sum, b: Sum) => (valueOf(a, by) - valueOf(b, by)) * (up ? 1 : -1) || b.calls - a.calls;

export function doneOf(rows: readonly ActivityRow[], model: string, order: Order): Done[] {
  const by = new Map<Activity, ActivityRow[]>();
  for (const r of rows) if (!model || keyOf(r) === model) by.set(r.activity, [...(by.get(r.activity) ?? []), r]);
  const first = compare(order);
  return [...by]
    .map(([activity, all]): Done => ({ activity, sum: sumOf(all), models: all.map((row) => ({ key: keyOf(row), row, sum: sumOf([row]) })).sort((a, b) => first(a.sum, b.sum)) }))
    .sort((a, b) => first(a.sum, b.sum));
}
