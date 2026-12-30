// What the bar at home makes of what the daemon tells (ADR 0118): which ways she can think stand in it, how much of
// each is gone, and which devices are there. Everything here is worked out from an answer and a moment.

import type { UsageOn, UsageProvider, UsageWay, UsageWayKind, UsageWindow } from "../../lib/contract";
import type { DevicesView, PeerView } from "../../lib/fleet";
import { parseStamp } from "../../lib/time";
import { standingOf } from "../settings/devices/words";

export const timeOf = (stamp: string | null | undefined): number | null => parseStamp(stamp)?.getTime() ?? null;

// ---------- the ways she can think ----------

/** This computer among those that have a way. */
export const hereOn = (way: UsageWay): UsageOn | undefined => way.on.find((o) => o.peer_id === undefined);

/** Those she can go now. One that only a computer has that is off stands in the panel alone. */
export const reachable = (ways: readonly UsageWay[]): UsageWay[] => ways.filter((w) => w.on.some((o) => o.online));

/** Those she thinks with now, on a computer that is on. Only they stand in the bar; while there is none, the first she
 *  could go does. */
export function inUse(ways: readonly UsageWay[]): UsageWay[] {
  const used = ways.filter((w) => w.on.some((o) => o.online && o.in_use));
  return used.length ? used : toSee(reachable(ways).length ? reachable(ways) : ways, 1);
}

/** What the person has to see first: the way she goes here, one that runs out, one she goes on another computer that is
 *  on, one that is here at all. */
function urgency(way: UsageWay): number {
  if (hereOn(way)?.in_use) return 0;
  if (way.room === "low" || way.room === "out") return 1;
  if (way.on.some((o) => o.online && o.in_use)) return 2;
  return hereOn(way) ? 3 : 4;
}

/** The `n` of them to see first, each at its lasting place. */
export function toSee(ways: readonly UsageWay[], n: number): UsageWay[] {
  const chosen = new Set([...ways].sort((a, b) => urgency(a) - urgency(b)).slice(0, n));
  return ways.filter((w) => chosen.has(w));
}

/** A limit as a line: how much of it is used, how much of its time is gone, and where in that time it runs out. */
export interface Share {
  used: number;
  gone: number | null;
  ends: number | null;
}

const part = (of: number): number => Math.min(1, Math.max(0, of));

export function shareOf(limit: UsageWindow): Share | null {
  if (limit.used_pct === undefined || limit.state !== "ok") return null;
  const [reset, out] = [timeOf(limit.resets_at), timeOf(limit.run_out_at)];
  const ends = reset !== null && out !== null && out < reset && limit.length_s ? part(1 - (reset - out) / (limit.length_s * 1000)) : null;
  return { used: part(limit.used_pct / 100), gone: limit.elapsed_pct === undefined ? null : part(limit.elapsed_pct / 100), ends };
}

/** The calendar month a key's calls are counted in: UTC's, whoever counts. */
export function monthOf(month: string): { from: number; to: number } {
  const [year, of] = month.split("-").map(Number) as [number, number];
  return { from: Date.UTC(year, of - 1, 1), to: Date.UTC(year, of, 1) };
}

/** What a key cost against its budget; null without one. */
export function budgetOf({ spent }: UsageWay, now: number): Share | null {
  if (spent?.used_pct === undefined) return null;
  const { from, to } = monthOf(spent.month);
  return { used: part(spent.used_pct / 100), gone: part((now - from) / (to - from)), ends: null };
}

/** How much of the free trial is used; null while our service does not say. It ends once and comes back never, so no
 *  notch stands for its time. */
export function trialShare({ trial }: UsageWay): Share | null {
  if (!trial || trial.state === "paused" || trial.state === "unreachable") return null;
  if (trial.state !== "active") return { used: 1, gone: null, ends: null };
  return { used: trial.granted_usd > 0 ? part(1 - trial.left_usd / trial.granted_usd) : 1, gone: null, ends: null };
}

/** The limit that ends her work first: a way's one figure is about it. */
export const firstOf = (way: UsageWay): UsageWindow | undefined => way.windows.find((w) => w.id === way.first);

export function lineOf(way: UsageWay, now: number): Share | null {
  const limit = firstOf(way);
  if (way.kind === "trial") return trialShare(way);
  return way.kind === "key" ? budgetOf(way, now) : limit ? shareOf(limit) : null;
}

/** When a way's figures were read last. */
export function readAt(way: UsageWay): number | null {
  const read = way.windows.map((w) => timeOf(w.read_at)).filter((at): at is number => at !== null);
  return read.length ? Math.max(...read) : null;
}

/** The oldest of the figures that stand: all of them together are as old as that. */
export function oldestOf(ways: readonly UsageWay[]): number | null {
  const read = ways.filter((w) => w.state === "ok").map(readAt).filter((at): at is number => at !== null);
  return read.length ? Math.min(...read) : null;
}

/** Every way she can think: the plan and the key of each provider, a model on a computer of the person's, and the free
 *  trial, which is never named among what is not in use: who has no invitation is not told of one here. */
export type Kind = `${UsageProvider}.${Exclude<UsageWayKind, "local" | "trial">}` | "local" | "trial";
const KINDS: readonly Kind[] = ["anthropic.plan", "anthropic.key", "openai.plan", "openai.key", "meta.plan", "meta.key", "local"];
export const kindOf = (way: UsageWay): Kind => (way.kind === "trial" ? "trial" : way.kind === "local" || !way.provider ? "local" : `${way.provider}.${way.kind}`);

/** All that are of one kind: five plans of one provider stand under one heading. */
export interface Group {
  kind: Kind;
  ways: UsageWay[];
}

/** By what they cost: what is paid by the month, and what is paid by use or runs at home. In each those she goes now
 *  come first, and a kind she goes before one she does not. */
export function columnsOf(ways: readonly UsageWay[]): { plans: Group[]; keys: Group[] } {
  const sorted = [...ways].sort((a, b) => urgency(a) - urgency(b));
  const groups = new Map<Kind, UsageWay[]>();
  for (const w of sorted) groups.set(kindOf(w), [...(groups.get(kindOf(w)) ?? []), w]);
  const all = [...groups].map(([kind, ways]) => ({ kind, ways }));
  const monthly = ({ kind }: Group) => kind.endsWith(".plan") || kind === "trial";
  return { plans: all.filter(monthly), keys: all.filter((g) => !monthly(g)) };
}

/** Those nobody goes. */
export const unusedOf = (ways: readonly UsageWay[]): Kind[] => KINDS.filter((k) => !ways.some((w) => kindOf(w) === k));

// ---------- the person's other devices ----------

/** A phone's page speaks every quarter of a minute while somebody looks at it, and that is written down once a minute. */
const PHONE_MS = 90_000;

/** Whether a device is there now. A computer is asked every half a minute; a phone is there while its page is open. */
export function isOn(peer: PeerView, now: number): boolean {
  if (peer.kind === "pc") return standingOf(peer) === "online";
  const seen = timeOf(peer.last_seen);
  return seen !== null && now - seen < PHONE_MS;
}

/** The other devices: those that are on first, then by name. */
export function othersOf(view: DevicesView | null, now: number): PeerView[] {
  return [...(view?.peers ?? [])].sort((a, b) => Number(isOn(b, now)) - Number(isOn(a, now)) || a.name.localeCompare(b.name));
}

/** What the Athena on a computer thinks with; `peer` is undefined for this one. */
export const usedOn = (ways: readonly UsageWay[], peer: string | undefined): UsageWay[] => ways.filter((w) => w.on.some((o) => o.peer_id === peer && o.in_use));
