// What the three versions of Monitoring make of what the daemon tells (ADR NEXT-sp): how much room each way has and
// until when, the one thing that matters now, how a limit was used and where that leads, and where the work went.
// The ways themselves are those of the bar at Home (around/model.ts). Everything here is worked out from an answer
// and a moment; what is not known is null and never 0.

import type { LedgerMonth, LedgerRow, Routine, UsageAcross, UsageOn, UsageReading, UsageSetting, UsageWay, UsageWindow } from "../../../lib/contract";
import { budgetOf, firstOf, hereOn, monthOf, shareOf, timeOf } from "../../around/model";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

// ---------- one way ----------

/** What is left of a way, 0 to 1; null when nothing tells, or when nothing limits it (`limited`). */
export function leftOf(way: UsageWay, now: number): number | null {
  const share = way.kind === "key" ? budgetOf(way, now) : way.kind === "plan" ? limitShare(firstOf(way)) : null;
  return share ? 1 - share.used : null;
}
const limitShare = (limit: UsageWindow | undefined) => (limit ? shareOf(limit) : null);

/** A model on the person's own computer never runs out, and neither does a key without a budget. */
export const limited = (way: UsageWay): boolean => way.kind === "plan" || (way.kind === "key" && way.spent?.budget_usd !== undefined);

/** When what is used comes back: the limit that ends her work first, or the end of a key's month. */
export function againAt(way: UsageWay): number | null {
  if (way.kind === "key") return way.spent?.budget_usd ? monthOf(way.spent.month).to : null;
  if (way.kind === "local") return null;
  if (way.room === "out") return timeOf(way.until);
  const limit = firstOf(way);
  return limit && shareOf(limit) ? timeOf(limit.resets_at) : null;
}

/** Whether somebody's Athena goes this way on a computer that is on. */
export const lit = (way: UsageWay): boolean => way.on.some((o) => o.online && o.in_use);
/** The Claude account of a plan on this computer; another computer's accounts are its own. */
export const accountOf = (way: UsageWay): string | null => /^plan:claude_code:([^/]+)$/.exec(way.id)?.[1] ?? null;
/** The plan's readings are kept here, under this name; null for what only another computer reads. */
export const sourceOf = (way: UsageWay): string | null => (way.kind === "plan" && way.engine !== "muse_code" && !way.id.includes("/") ? way.id : null);

// ---------- the one thing that matters now ----------

export type HeadKind = "none" | "idle" | "out" | "low" | "unknown" | "free" | "open" | "ok";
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
const KIND = ["plan", "local", "key"] as const;

/** Where she could go on: here, with room. The same program first (that is one press), then what costs nothing more. */
export function otherOf(way: UsageWay, ways: readonly UsageWay[], now: number): UsageWay | undefined {
  return ways
    .filter((w) => w !== way && w.room === "ok" && hereOn(w))
    .sort((a, b) => Number(b.engine === way.engine) - Number(a.engine === way.engine) || KIND.indexOf(a.kind) - KIND.indexOf(b.kind) || (leftOf(b, now) ?? 1) - (leftOf(a, now) ?? 1))[0];
}

export function headOf({ ways }: UsageAcross, now: number): Head {
  if (!ways.length) return { kind: "none", act: { do: "engine" } };
  const way = ways.filter((w) => hereOn(w)?.in_use).sort(worse)[0];
  if (!way) return { kind: "idle", act: { do: "engine" } };
  if (way.room === "ok") {
    const bad = ways.filter((w) => (w.room === "out" || w.room === "low") && w.on.some((o) => o.peer_id !== undefined && o.online && o.in_use)).sort(worse)[0];
    return {
      kind: way.kind === "local" ? "free" : limited(way) ? "ok" : "open",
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

/** A key's month against its budget. `calls`: what each cost, when all of the month's are known here. */
export function monthSpan(way: UsageWay, calls: readonly { at: number; usd: number }[] | null, now: number): Span | null {
  const { spent } = way;
  if (!spent?.budget_usd) return null;
  const { from, to } = monthOf(spent.month);
  const budget = spent.budget_usd;
  const used = (spent.spent_usd + spent.held_usd) / budget;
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

export type Sum = Pick<LedgerMonth, "calls" | "cost_usd" | "unpriced" | "plan_calls" | "plan_usd">;
export type Measure = "billed" | "plan" | "calls";
export const amount = (x: Sum | undefined, of: Measure): number => (!x ? 0 : of === "billed" ? x.cost_usd : of === "plan" ? (x.plan_usd ?? 0) : x.calls);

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

/** The calls this computer made on a way. A call does not say which of two accounts it went on: `shared`, then. */
export function callsOf(way: UsageWay, ways: readonly UsageWay[], rows: readonly LedgerRow[]): { rows: LedgerRow[]; shared: boolean } {
  if (!hereOn(way)) return { rows: [], shared: false };
  return { rows: rows.filter((r) => r.engine === way.engine), shared: ways.some((w) => w.id !== way.id && w.engine === way.engine && hereOn(w) !== undefined) };
}

// ---------- what may be changed ----------

export const numberOf = (settings: readonly UsageSetting[] | null, key: string): number | undefined => {
  const v = settings?.find((s) => s.key === key)?.value;
  return typeof v === "number" ? v : undefined;
};

/** A step that suits a setting's range: percent by five, hours by one, dollars by five. */
export function stepped(s: UsageSetting, by: 1 | -1): number {
  const [low, high] = [s.min ?? -Infinity, s.max ?? Infinity];
  const step = s.unit === "percent" || s.unit === "USD" ? 5 : 1;
  const v = typeof s.value === "number" ? s.value : 0;
  const next = by > 0 ? Math.floor(v / step + 1e-9) * step + step : Math.ceil(v / step - 1e-9) * step - step;
  return Math.min(high, Math.max(low, next));
}

/** Those a full plan can hold: a twin's never wait, and neither does one that is paused. */
export const holdable = (routines: readonly Routine[]): Routine[] => routines.filter((r) => !r.id.startsWith("twin:"));

// ---------- the computers ----------

export interface Computer {
  /** "" for the one that answers. */
  id: string;
  name: string;
  online: boolean;
  /** It told nothing of its ways. */
  silent: boolean;
  uses: { way: UsageWay; on: UsageOn }[];
  has: UsageWay[];
}

/** Every computer that thinks, this one first, those that are on before those that are not. `here`: this one's name
 *  where no way says it. */
export function computersOf({ ways, silent }: UsageAcross, here: string): Computer[] {
  const by = new Map<string, Computer>([["", { id: "", name: here, online: true, silent: false, uses: [], has: [] }]]);
  for (const way of ways)
    for (const on of way.on) {
      const id = on.peer_id ?? "";
      const c = by.get(id) ?? { id, name: on.name, online: on.online, silent: false, uses: [], has: [] };
      if (on.name) c.name = on.name;
      c.has.push(way);
      if (on.in_use) c.uses.push({ way, on });
      by.set(id, c);
    }
  for (const on of silent) by.set(on.peer_id ?? on.name, { id: on.peer_id ?? on.name, name: on.name, online: on.online, silent: true, uses: [], has: [] });
  const [me, ...rest] = by.values();
  return [me!, ...rest.sort((a, b) => Number(a.silent) - Number(b.silent) || Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))];
}

/** Puts things that each want to stand somewhere side by side, no two nearer than `gap`, in `[from, to]`. */
export function apart(wants: readonly number[], gap: number, from: number, to: number): number[] {
  const order = wants.map((w, i) => ({ w, i })).sort((a, b) => a.w - b.w || a.i - b.i);
  const step = Math.min(gap, order.length > 1 ? (to - from) / (order.length - 1) : gap);
  const xs = order.map((o) => Math.min(to, Math.max(from, o.w)));
  for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i]!, xs[i - 1]! + step);
  if (xs.length) xs[xs.length - 1] = Math.min(to, xs[xs.length - 1]!);
  for (let i = xs.length - 2; i >= 0; i--) xs[i] = Math.min(xs[i]!, xs[i + 1]! - step);
  const out = new Array<number>(wants.length);
  order.forEach((o, k) => (out[o.i] = xs[k]!));
  return out;
}

/** The middle of the widest room that is left between those that stand already, once for each of `n`. */
export function between(taken: readonly number[], n: number, from: number, to: number): number[] {
  const all = [...taken];
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    // to an edge it may stand at the edge itself, so that room counts twice
    const xs = [...all].sort((a, b) => a - b);
    const rooms = xs.length ? [{ at: from, wide: 2 * (xs[0]! - from) }, ...xs.slice(1).map((x, i) => ({ at: (x + xs[i]!) / 2, wide: x - xs[i]! })), { at: to, wide: 2 * (to - xs[xs.length - 1]!) }] : [{ at: (from + to) / 2, wide: to - from }];
    const best = rooms.reduce((a, b) => (b.wide > a.wide ? b : a)).at;
    all.push(best);
    out.push(best);
  }
  return out;
}
