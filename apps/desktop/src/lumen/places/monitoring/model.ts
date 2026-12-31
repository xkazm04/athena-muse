// What Monitoring makes of what the daemon tells (ADR 0197): the accounts she thinks with, on one side the monthly
// subscriptions and on the other the paid API keys, which of them needs the person first, how each was used and where
// that leads, and where the work went. A model that runs on a computer of the person's is no account and stands in none
// of it. Everything here is worked out from an answer and a moment; what is not known is null and never 0.

import type { LedgerMonth, LedgerRow, Routine, UsageAcross, UsageOn, UsageReading, UsageSetting, UsageWay, UsageWindow } from "../../../lib/contract";
import { budgetOf, firstOf, hereOn, monthOf, shareOf, timeOf } from "../../around/model";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

// ---------- the accounts ----------

export type HalfKey = "plan" | "key";

/** What she pays for with an account: a subscription or a key. */
export const accountsOf = (ways: readonly UsageWay[]): UsageWay[] => ways.filter((w) => w.kind !== "local" && w.kind !== "trial");

/** The computers that are on and work without any account of theirs, on a model of their own or on the free trial, this
 *  one first. */
export function withoutAccount(ways: readonly UsageWay[]): UsageOn[] {
  const own = ways.filter((w) => w.kind === "local" || w.kind === "trial").flatMap((w) => w.on.filter((o) => o.online && o.in_use));
  return own.sort((a, b) => Number(a.peer_id !== undefined) - Number(b.peer_id !== undefined));
}

/** What is left of a way, 0 to 1; null when nothing tells, or when nothing limits it. */
export function leftOf(way: UsageWay, now: number): number | null {
  const share = way.kind === "key" ? budgetOf(way, now) : limitShare(firstOf(way));
  return share ? 1 - share.used : null;
}
const limitShare = (limit: UsageWindow | undefined) => (limit ? shareOf(limit) : null);

/** What a key has cost this month, with the calls that are running. */
export const spentOf = ({ spent }: UsageWay): number => (spent ? spent.spent_usd + spent.held_usd : 0);

/** When what is used comes back: the limit that ends her work first, or the end of a key's month. */
export function againAt(way: UsageWay): number | null {
  if (way.kind === "key") return way.spent?.budget_usd ? monthOf(way.spent.month).to : null;
  if (way.room === "out") return timeOf(way.until);
  const limit = firstOf(way);
  return limit && shareOf(limit) ? timeOf(limit.resets_at) : null;
}

/** Whether the person has something to do or to know about it. */
export const needs = (way: UsageWay): boolean => needOf(way) < CALM;
const CALM = 3;
const needOf = (way: UsageWay): number => (way.room === "out" ? 0 : way.room === "low" ? 1 : way.state === "signed_out" ? 2 : CALM);

/** Nothing was used of it, or nothing is known of that. */
export const idle = (way: UsageWay, now: number): boolean => !lit(way) && (way.kind === "key" ? spentOf(way) <= 0 : (leftOf(way, now) ?? 1) >= 1);

/** One half as it stands there: what needs the person first, then what is in use now, then the most used. */
export function halfOf(ways: readonly UsageWay[], half: HalfKey, now: number): UsageWay[] {
  const used = (w: UsageWay) => (w.kind === "key" ? spentOf(w) : 1 - (leftOf(w, now) ?? 2));
  const at = (w: UsageWay) => w.on.filter((o) => o.online && o.in_use).length;
  return ways.filter((w) => w.kind === half).sort((a, b) => needOf(a) - needOf(b) || at(b) - at(a) || used(b) - used(a) || a.id.localeCompare(b.id));
}

export interface Bill {
  spent: number;
  /** Est.: what the month comes to at this pace; null where a key that was used does not tell. */
  ahead: number | null;
}

/** What the keys have cost this month, all of them together. */
export function billOf(keys: readonly UsageWay[]): Bill {
  const known = keys.every((k) => !spentOf(k) || k.spent?.forecast_usd !== undefined);
  return { spent: keys.reduce((a, k) => a + spentOf(k), 0), ahead: known ? keys.reduce((a, k) => a + (k.spent?.forecast_usd ?? 0), 0) : null };
}

/** Whether somebody's Athena goes this way on a computer that is on. */
export const lit = (way: UsageWay): boolean => way.on.some((o) => o.online && o.in_use);
/** The Claude account of a plan on this computer; another computer's accounts are its own. */
export const accountOf = (way: UsageWay): string | null => /^plan:claude_code:([^/]+)$/.exec(way.id)?.[1] ?? null;
/** The plan's readings are kept here, under this name; null for what only another computer reads. */
export const sourceOf = (way: UsageWay): string | null => (way.kind === "plan" && way.engine !== "muse_code" && !way.id.includes("/") ? way.id : null);

// ---------- the one thing that matters now ----------

export type HeadKind = "none" | "idle" | "apart" | "out" | "low" | "unknown" | "open" | "ok";
export type HeadAct = { do: "switch" | "sign_in"; account: string; way: UsageWay } | { do: "engine" };
export interface Head {
  kind: HeadKind;
  way?: UsageWay;
  /** Another way on this computer that has room, when `way` has not. */
  other?: UsageWay;
  /** A way in use on another computer that is on, when it has little or no room and this one is well. */
  elsewhere?: { way: UsageWay; on: UsageOn };
  act?: HeadAct;
}

const WORST = ["out", "low", "unknown", "ok"] as const;
const worse = (a: UsageWay, b: UsageWay) => WORST.indexOf(a.room) - WORST.indexOf(b.room);

/** Where she could go on: here, with room. The same program first (that is one press), then what costs nothing more. */
export function otherOf(way: UsageWay, ways: readonly UsageWay[], now: number): UsageWay | undefined {
  return ways
    .filter((w) => w !== way && w.room === "ok" && hereOn(w))
    .sort((a, b) => Number(b.engine === way.engine) - Number(a.engine === way.engine) || Number(a.kind === "key") - Number(b.kind === "key") || (leftOf(b, now) ?? 1) - (leftOf(a, now) ?? 1))[0];
}

export function headOf({ ways: all }: UsageAcross, now: number): Head {
  const ways = accountsOf(all);
  if (withoutAccount(all).some((o) => o.peer_id === undefined) && !ways.some((w) => hereOn(w)?.in_use)) return { kind: "apart" };
  if (!ways.length) return { kind: "none", act: { do: "engine" } };
  const way = ways.filter((w) => hereOn(w)?.in_use).sort(worse)[0];
  if (!way) return { kind: "idle", act: { do: "engine" } };
  if (way.room === "ok") {
    const bad = ways.filter((w) => (w.room === "out" || w.room === "low") && w.on.some((o) => o.peer_id !== undefined && o.online && o.in_use)).sort(worse)[0];
    return {
      kind: way.kind === "plan" || way.spent?.budget_usd ? "ok" : "open",
      way,
      ...(bad ? { elsewhere: { way: bad, on: bad.on.find((o) => o.peer_id !== undefined && o.online && o.in_use)! } } : {}),
    };
  }
  const account = accountOf(way);
  if (way.state === "signed_out" && account) return { kind: "unknown", way, act: { do: "sign_in", account, way } };
  const other = otherOf(way, ways, now);
  const to = other && accountOf(other);
  const act: HeadAct | undefined = other ? (to && account ? { do: "switch", account: to, way: other } : { do: "engine" }) : way.room === "unknown" ? undefined : { do: "engine" };
  return { kind: way.room, way, ...(other ? { other } : {}), ...(act ? { act } : {}) };
}

// ---------- paid for and not used ----------

export interface Unused {
  way: UsageWay;
  /** Est.: so much of it would be left when it starts again. */
  share: number;
  at: number;
  /** When that was read. */
  read: number | null;
}

/** The weeks of which much would be left over, the most first. A session is too short to say it of. What an older
 *  reading leads to is still worth saying, until that week is over. */
export function unusedOf(ways: readonly UsageWay[], fromPct: number, now: number): Unused[] {
  return ways
    .flatMap((way) => {
      const week = way.kind === "plan" && (way.state === "ok" || way.state === "stale") ? way.windows.find((w) => w.id === "week") : undefined;
      const at = timeOf(week?.resets_at);
      return week?.unused_pct !== undefined && at !== null && at > now && week.unused_pct >= fromPct ? [{ way, share: week.unused_pct / 100, at, read: timeOf(week.read_at) }] : [];
    })
    .sort((a, b) => b.share - a.share);
}

// ---------- how a limit was used, and where that leads ----------

export interface Point {
  at: number;
  /** 0 to 1. */
  used: number;
}
export interface Span {
  from: number;
  to: number;
  /** What was read, after the nothing it began with. */
  read: Point[];
  /** Est., from the last point on; empty for a time that is over. */
  ahead: Point[];
  /** Est.: it is full from here on, before it starts again. */
  full: number | null;
  now: boolean;
}

/** Two resets that far apart are told of one window: programs round. */
const SAME = HOUR;
/** Of a window that is over, the last reading stands for its end only when it came this near to it, as a share. */
const LATE = 0.2;

/** The windows of one limit, the oldest first and the running one last. */
export function spansOf(limit: UsageWindow, readings: readonly UsageReading[], now: number): Span[] {
  const [reset, length] = [timeOf(limit.resets_at), (limit.length_s ?? 0) * 1000];
  if (!length) return [];
  const spans: Span[] = [];
  for (const r of readings) {
    const [at, to] = [timeOf(r.at), timeOf(r.resets_at)];
    if (at === null || to === null || at > to) continue;
    let span = spans.find((s) => Math.abs(s.to - to) < SAME);
    if (!span) spans.push((span = { from: to - length, to, read: [], ahead: [], full: null, now: false }));
    span.read.push({ at, used: Math.min(1, r.used_pct / 100) });
  }
  if (reset !== null && limit.used_pct !== undefined && limit.state === "ok") {
    let span = spans.find((s) => Math.abs(s.to - reset) < SAME);
    if (!span) spans.push((span = { from: reset - length, to: reset, read: [], ahead: [], full: null, now: true }));
    span.now = true;
    const last: Point = { at: Math.min(now, reset), used: Math.min(1, limit.used_pct / 100) };
    span.read = [...span.read.filter((p) => p.at < last.at), last];
    span.full = timeOf(limit.run_out_at);
    if (span.full !== null && span.full >= reset) span.full = null;
    if (span.full !== null) span.ahead = [{ at: Math.max(span.full, last.at), used: 1 }, { at: reset, used: 1 }];
    else if (limit.unused_pct !== undefined) span.ahead = [{ at: reset, used: Math.max(last.used, 1 - limit.unused_pct / 100) }];
  }
  return spans.sort((a, b) => a.to - b.to);
}

/** Without a budget what the month comes to stands this high, as a share: nothing is over it to run into. */
const OPEN = 0.72;

/** So many dollars a key's month is drawn against: its budget, or without one a little more than it comes to. */
export function wholeOf(way: UsageWay): number {
  const { spent } = way;
  return spent?.budget_usd || Math.max(spent?.forecast_usd ?? 0, spentOf(way)) / OPEN || 1;
}

/** A key's month, as a share of `wholeOf`. `calls`: what each cost, when all of the month's are known here. */
export function monthSpan(way: UsageWay, calls: readonly { at: number; usd: number }[] | null, now: number): Span | null {
  const { spent } = way;
  if (!spent) return null;
  const { from, to } = monthOf(spent.month);
  const budget = wholeOf(way);
  const used = spentOf(way) / budget;
  const read: Point[] = [];
  let sum = 0;
  for (const c of calls ?? []) read.push({ at: c.at, used: Math.min(1, (sum += c.usd / budget)) });
  // the calls have to come to what the daemon says, or the way there is not known
  const agrees = read.length > 0 && Math.abs(sum - used) < 0.05 * Math.max(used, 0.05);
  const last = { at: Math.min(now, to), used: Math.min(1, used) };
  const end = spent.forecast_usd === undefined ? null : spent.forecast_usd / budget;
  const full = end !== null && end > 1 && used < 1 ? last.at + ((1 - used) / (end - used)) * (to - last.at) : null;
  const ahead = end === null || used >= 1 ? [] : full !== null ? [{ at: full, used: 1 }, { at: to, used: 1 }] : [{ at: to, used: Math.max(last.used, end) }];
  return { from, to, read: [...(agrees ? read : []), last], ahead, full, now: true };
}

/** How full a window that is over was at its end; null when nothing was read near it. */
export function endOf(span: Span): number | null {
  const last = span.read[span.read.length - 1];
  return !span.now && last && span.to - last.at < LATE * (span.to - span.from) ? last.used : null;
}

/** How much was used at a moment: what was read, or what lies ahead (est.); null where nothing is known. */
export function usedAt(spans: readonly Span[], at: number): { used: number; est: boolean; span: Span } | null {
  const span = spans.find((s) => at >= s.from && at <= s.to);
  if (!span) return null;
  const read = [{ at: span.from, used: 0 }, ...span.read];
  const last = read[read.length - 1]!;
  if (at > last.at && !span.now) return null;
  const line = at > last.at ? [last, ...span.ahead] : read;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    if (at <= b.at) return { used: a.used + (b.used - a.used) * (b.at === a.at ? 1 : (at - a.at) / (b.at - a.at)), est: at > last.at, span };
  }
  return null;
}

// ---------- where it went ----------

export type Sum = Pick<LedgerMonth, "calls" | "cost_usd" | "unpriced" | "plan_calls" | "plan_usd" | "free_calls">;
export type Measure = "billed" | "plan" | "calls";
/** A call no account paid for (on a model of this computer, or simulated) is counted in none of them. */
export const amount = (x: Sum | undefined, of: Measure): number => (!x ? 0 : of === "billed" ? x.cost_usd : of === "plan" ? (x.plan_usd ?? 0) : x.calls - (x.free_calls ?? 0));
/** The calls an account paid for. */
export const paidRows = (rows: readonly LedgerRow[]): LedgerRow[] => rows.filter((r) => r.engine !== "local" && r.engine !== "scripted");

export const monthKey = (at: number): string => new Date(at).toISOString().slice(0, 7);

/** The last `most` months up to this one, the oldest first, from the first that had a call, and never less than `least`.
 *  One that had none is a month without calls, and stands. */
export function monthsOf(months: readonly LedgerMonth[], now: number, most: number, least = 1): LedgerMonth[] {
  const by = new Map(months.map((m) => [m.month, m]));
  const first = [...by.keys()].sort()[0] ?? monthKey(now);
  const out: LedgerMonth[] = [];
  const d = new Date(now);
  for (let i = most - 1; i >= 0; i--) {
    const month = monthKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    if (month >= first || i < least) out.push(by.get(month) ?? { month, calls: 0, cost_usd: 0, cost_estimated: false });
  }
  return out;
}

export interface Tally {
  key: string;
  calls: number;
}

/** Calls counted by what they have in common, the most first. */
export function tally(rows: readonly LedgerRow[], of: (row: LedgerRow) => string): Tally[] {
  const n = new Map<string, number>();
  for (const r of rows) n.set(of(r), (n.get(of(r)) ?? 0) + 1);
  return [...n].map(([key, calls]) => ({ key, calls })).sort((a, b) => b.calls - a.calls || a.key.localeCompare(b.key));
}

/** The calls this computer made on a way. One on Claude Code that does not say its account was made before that was kept:
 *  `unsaid` counts them, and nobody guesses whose they were. */
export function callsOf(way: UsageWay, rows: readonly LedgerRow[]): { rows: LedgerRow[]; unsaid: number } {
  if (!hereOn(way)) return { rows: [], unsaid: 0 };
  const engine = rows.filter((r) => r.engine === way.engine);
  const account = accountOf(way);
  if (account === null) return { rows: engine, unsaid: 0 };
  return { rows: engine.filter((r) => r.account === account), unsaid: engine.filter((r) => r.account === undefined).length };
}

// ---------- what may be changed ----------

export const numberOf = (settings: readonly UsageSetting[] | null, key: string): number | undefined => {
  const v = settings?.find((s) => s.key === key)?.value;
  return typeof v === "number" ? v : undefined;
};

/** A step that suits a setting's range: percent by five, hours by one, dollars by five. */
export function stepped(s: UsageSetting, by: 1 | -1): number {
  const [low, high] = [s.min ?? -Infinity, s.max ?? Infinity];
  const step = s.unit === "percent" || s.unit === "%" || s.unit === "USD" ? 5 : 1;
  const v = typeof s.value === "number" ? s.value : 0;
  const next = by > 0 ? Math.floor(v / step + 1e-9) * step + step : Math.ceil(v / step - 1e-9) * step - step;
  return Math.min(high, Math.max(low, next));
}

/** Those a full plan can hold: a twin's never wait, and neither does one that is paused. */
export const holdable = (routines: readonly Routine[]): Routine[] => routines.filter((r) => !r.id.startsWith("twin:"));
