// How the bar at home says things (ADR 0118). In the bar a way has two or three words: how much is used, and as soon as
// it matters more, until when. In the panel it has its limits, where it is, and one sentence when something is up with it.

import type { FriendItem, UsageOn, UsageWay, UsageWindow } from "../../lib/contract";
import type { PeerView } from "../../lib/fleet";
import { daysApart, dayWord } from "../home/words";
import { andList, comma, dateFormat, lengthOf, numberFormat, usdOf, wholeUsdOf } from "../locale/format";
import { t } from "../locale/t";
import { ago, presenceCaption } from "../settings/devices/words";
import { budgetOf, firstOf, isOn, kindOf, monthOf, readAt, type Share, shareOf, timeOf, trialShare, unusedOf, usedOn } from "./model";
import { trialBrief, trialName, trialNote, trialSum } from "../trial/words";

const HOUR = 3_600_000;
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const small = (word: string) => word.charAt(0).toLowerCase() + word.slice(1);

// ---------- when ----------

/** An hour as people say it: "6 PM", "6:05 PM". */
const hourOf = (at: number) => dateFormat({ hour: "numeric", ...(new Date(at).getMinutes() ? { minute: "2-digit" } : {}) }).format(at);

/** So near that the hour alone says it: today, and over midnight too. */
const near = (at: number, now: number) => at - now < 14 * HOUR || daysApart(now, at) === 0;

/** A moment to come in one word: "6:05 PM", "Tue", "3 Jan". */
export function soonWord(at: number, now: number): string {
  if (near(at, now)) return hourOf(at);
  return dateFormat(daysApart(now, at) < 7 ? { weekday: "short" } : { day: "numeric", month: "short" }).format(at);
}

/** The same in full: "6:05 PM", "Tuesday, 4 PM", "3 January". */
export function whenWord(at: number, now: number): string {
  if (near(at, now)) return hourOf(at);
  const day = dayWord(at, now);
  return daysApart(now, at) < 7 ? t("home.on", { day, time: hourOf(at) }) : day;
}

export const agoOf = (at: number, now: number): string => ago(new Date(at).toISOString(), now);

// ---------- what a way is called ----------

/** The program that knows a plan. */
const PROGRAM: Partial<Record<UsageWay["engine"], string>> = { claude_code: "Claude Code", codex: "Codex", muse_code: "Muse Code" };
/** Its program's word for a plan is a small one: "max". */
const PLAN: Partial<Record<UsageWay["engine"], string>> = { claude_code: "Claude {plan}", codex: "ChatGPT {plan}", muse_code: "Muse Code {plan}" };

/** What it is called: "Claude Max", "OpenAI API key", the model that runs on a computer of theirs, and the person's own
 *  name for the account. */
export function nameOf(way: UsageWay): string {
  const model = way.kind === "local" ? way.on.find((o) => o.model)?.model : undefined;
  const plan = way.plan ? PLAN[way.engine]?.replace("{plan}", capital(way.plan)) : undefined;
  const kind = kindOf(way);
  const name = model ?? plan ?? (kind === "trial" ? trialName(way.trial?.kind ?? "gift") : t(`around.kind.${kind}`));
  return way.name ? `${name} · ${way.name}` : name;
}

/** What could be used too; "" when everything is. */
export function unusedWords(ways: readonly UsageWay[]): string {
  const kinds = unusedOf(ways).filter((k) => k !== "trial");
  return kinds.length ? t("around.unused", { list: kinds.map((k) => t(`around.kind.${k}`)).join(comma()) }) : "";
}

export function limitName({ id }: UsageWindow): string {
  if (id === "session" || id === "week") return t(`around.limit.${id}`);
  if (id.startsWith("week:")) return t("around.limit.model", { model: capital(id.slice(5)) });
  const minutes = Number(id.split(":")[1]);
  return minutes % 1440 === 0 ? numberFormat({ style: "unit", unit: "day", unitDisplay: "long" }).format(minutes / 1440) : lengthOf(minutes);
}

export const monthName = (month: string): string => dateFormat({ month: "long", timeZone: "UTC" }).format(monthOf(month).from);

// ---------- how a way stands ----------

const shareWord = (used: number): string => numberFormat({ style: "percent", maximumFractionDigits: 0 }).format(used);
const percent = (used: number): string => t("around.used", { share: shareWord(used) });
const usedOf = (limit: UsageWindow | undefined): number => (limit && shareOf(limit)?.used) ?? 0;
/** What a key cost, with the calls that are running. In the bar cents tell nothing of ten dollars. */
function sumOf({ spent_usd, held_usd }: NonNullable<UsageWay["spent"]>, short: boolean): string {
  const sum = spent_usd + held_usd;
  return usdOf(sum, short && sum >= 10 ? { maximumFractionDigits: 0 } : {});
}
/** The same, and of how much. */
const ofBudget = (spent: NonNullable<UsageWay["spent"]>, budget: number, short: boolean): string =>
  t("around.spent.of", { sum: sumOf(spent, short), budget: wholeUsdOf(budget) });

/** Why nothing is known, in a word or two. */
function notKnown(way: UsageWay): string {
  if (way.engine === "muse_code") return t("around.not.told");
  const { state } = way;
  return state === "signed_out" || state === "unread" || state === "stale" || state === "unreadable" ? t(`around.not.${state}`) : t("around.not.began");
}

/** How it stands, for the bar. */
export function briefOf(way: UsageWay, now: number): string {
  if (way.kind === "local") return t("around.free");
  if (way.trial) return trialBrief(way.trial);
  if (way.room === "unknown") return notKnown(way);
  const { spent } = way;
  if (spent) return way.room !== "ok" && spent.budget_usd ? ofBudget(spent, spent.budget_usd, true) : t("around.spent", { sum: sumOf(spent, true) });
  const [limit, until] = [firstOf(way), timeOf(way.until)];
  const out = timeOf(limit?.run_out_at);
  if (way.room === "out" && until !== null) return t("around.back", { when: soonWord(until, now) });
  if (way.room === "low" && out !== null) return t("around.out", { when: soonWord(out, now) });
  return percent(usedOf(limit));
}

/** One line about it for who asks or listens: what it is, how it stands, and when it starts again. */
export function sayOf(way: UsageWay, now: number): string {
  const limit = firstOf(way);
  const [share, reset] = [limit && shareOf(limit), timeOf(limit?.resets_at)];
  const parts = [briefOf(way, now)];
  if (limit && share) {
    parts[0] = `${limitName(limit)} ${percent(share.used)}`;
    if (way.room !== "ok") parts.push(briefOf(way, now));
    if (reset !== null && way.room !== "out") parts.push(`${t("around.col.again")} ${whenWord(reset, now)}`);
  }
  return `${nameOf(way)}: ${parts.join(comma())}`;
}

/** Beside its name: what a key cost, and of how much, or that nothing limits it. */
export function amountOf(way: UsageWay): string {
  const { spent } = way;
  if (way.trial) return trialSum(way.trial);
  if (!spent) return way.kind === "local" ? t("around.free") : "";
  return spent.budget_usd ? ofBudget(spent, spent.budget_usd, false) : t("around.spent", { sum: sumOf(spent, false) });
}

/** One of its limits in the panel. */
export interface LimitRow {
  id: string;
  name: string;
  share: Share | null;
  used: string;
  again: string;
}

const usedWord = (share: Share | null): string => (share ? shareWord(share.used) : "");

/** A plan's limits as its program tells them; a key's month, when it has a budget; the free trial as one. */
export function rowsOf(way: UsageWay, now: number): LimitRow[] {
  if (way.trial) {
    const share = trialShare(way);
    const until = timeOf(way.trial.until);
    return [{ id: "trial", name: t("trial.set.used"), share, used: usedWord(share), again: until === null || way.room === "out" ? "" : t("trial.ends", { day: dayWord(until, now) }) }];
  }
  if (way.spent) {
    const share = budgetOf(way, now);
    if (!share) return [];
    const { month } = way.spent;
    return [{ id: "month", name: capital(monthName(month)), share, used: usedWord(share), again: dayWord(monthOf(month).to, now) }];
  }
  return way.windows.map((w) => {
    const [share, reset] = [shareOf(w), timeOf(w.resets_at)];
    return { id: w.id, name: limitName(w), share, used: usedWord(share), again: reset !== null && share ? whenWord(reset, now) : "" };
  });
}

// ---------- where it is ----------

const placeOf = (on: UsageOn): string => (on.peer_id === undefined ? t("around.here") : t(on.online ? "around.on" : "around.on.off", { name: on.name }));

/** Where she goes this way, and where else it is. `alone`: there is no other computer, so where goes without saying. */
export function whereOf(way: UsageWay, alone: boolean): string {
  const used = way.on.filter((o) => o.in_use);
  if (alone) return used.length ? t("around.in_use") : "";
  const list = (of: UsageOn[]) => andList(of.map(placeOf));
  const rest = way.on.filter((o) => !o.in_use);
  if (!used.length) return rest.length === 1 && rest[0]!.peer_id === undefined ? t("around.here.only") : list(rest);
  const now = t("around.in_use.where", { where: list(used) });
  return rest.length ? t("around.also", { used: now, where: list(rest) }) : now;
}

/** The one sentence it needs beside its figures; "" when they say it all. */
export function noteOf(way: UsageWay, now: number): string {
  const program = PROGRAM[way.engine] ?? "";
  const last = readAt(way);
  if (way.kind === "local") return "";
  if (way.trial) return trialNote(way.trial) || (way.room === "low" ? t("trial.note.low") : "");
  if (way.room === "out") {
    const until = timeOf(way.until);
    const said = way.spent
      ? [t("around.note.out.key", { month: monthName(way.spent.month) })]
      : [t(usedOf(firstOf(way)) < 1 ? "around.note.near" : "around.note.out"), until === null ? t("around.note.room.open") : t("around.note.room", { when: whenWord(until, now) })];
    return [...said, ...(way.holds ? [t("around.note.holds")] : [])].join(" ");
  }
  if (way.room === "low") {
    const out = timeOf(firstOf(way)?.run_out_at);
    if (way.spent) return t("around.note.low.key", { month: monthName(way.spent.month) });
    return out === null ? "" : t("around.note.low", { when: whenWord(out, now) });
  }
  if (way.spent) return way.spent.budget_usd ? "" : t("around.note.key");
  const off = way.on.every((o) => !o.online) ? way.on[0] : undefined;
  if (off) return t("around.note.off", { name: off.name, when: off.said ? ago(off.said, now) : "" });
  if (way.room === "ok") return "";
  if (way.engine === "muse_code") return t("around.note.muse");
  switch (way.state) {
    case "signed_out":
      return t("around.note.signed_out", { program, where: andList(way.on.map(placeOf)) });
    case "stale":
      return last === null ? t("around.note.unread") : t("around.note.stale", { when: agoOf(last, now) });
    case "unreadable":
      return t("around.note.unreadable", { program });
    case "ok":
      return t("around.note.began");
    default:
      return t("around.note.unread");
  }
}

/** A computer that told nothing of its ways since this Athena started. */
export const silentOf = (on: UsageOn): string => t(on.online ? "around.silent.old" : "around.silent.off", { name: on.name });

// ---------- the devices and the friends ----------

/** How another device stands: on, or since when not. */
export const standsOf = (peer: PeerView, now: number): string =>
  peer.kind === "phone" && isOn(peer, now) ? t("around.device.page") : small(presenceCaption(peer, now));

/** What the Athena on a computer thinks with; "" when it did not say. */
export function thinksWith(ways: readonly UsageWay[], peer: string | undefined): string {
  const used = usedOn(ways, peer);
  return used.length ? t("around.device.thinks", { ways: andList(used.map(nameOf)) }) : "";
}

export function friendStands({ state, heard }: FriendItem, now: number): string {
  if (state !== "away") return t(`around.friend.${state}`);
  return heard ? t("around.friend.away", { when: ago(heard, now) }) : t("around.friend.never");
}
