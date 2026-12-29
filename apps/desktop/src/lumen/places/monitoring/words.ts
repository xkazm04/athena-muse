// How Monitoring says things (ADR NEXT-sp). What a way, a limit and a moment are called is the bar's to say
// (around/words.ts); here is what this page says beyond that: how much is left, and the one thing that matters now.

import type { LedgerMonth, Surface, UsageWay, UsageWindow } from "../../../lib/contract";
import { monthOf, readAt, shareOf, timeOf } from "../../around/model";
import { agoOf, limitName, monthName, nameOf, noteOf, soonWord, whenWord } from "../../around/words";
import { dateFormat, dollarsOf, lengthOf, numberFormat, usdOf, wholeUsdOf } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { againAt, amount, type Bill, DAY, HOUR, type Head, leftOf, type Measure, spentOf } from "./model";

export const shareWord = (of: number): string => numberFormat({ style: "percent", maximumFractionDigits: 0 }).format(of);

/** A sum at a glance: cents tell nothing of a hundred dollars, and parts of a cent nothing at all. */
export const sumWord = (usd: number): string => (usd >= 100 ? wholeUsdOf(Math.round(usd)) : usd > 0 && usd < 0.01 ? dollarsOf("<$0.01") : usdOf(usd));

/** A length of time as people say it: "3 days", "14 hr". */
export function spanWord(ms: number): string {
  if (ms >= 2 * DAY) return numberFormat({ style: "unit", unit: "day", unitDisplay: "long", maximumFractionDigits: 0 }).format(ms / DAY);
  return lengthOf(ms >= HOUR ? Math.round(ms / HOUR) * 60 : Math.max(1, Math.round(ms / 60_000)));
}

/** The figure an account is seen by from afar, and what it is a figure of: what is left of a subscription, and what a key
 *  has cost. */
export function figureOf(way: UsageWay, now: number): { figure: string; of: string } {
  const { spent } = way;
  if (spent) return { figure: sumWord(spentOf(way)), of: spent.budget_usd === undefined ? "" : t("monitoring.spent.of", { budget: wholeUsdOf(spent.budget_usd) }) };
  const left = leftOf(way, now);
  return left === null ? { figure: "", of: t("monitoring.unknown") } : { figure: shareWord(left), of: t("monitoring.left") };
}

/** Under it: when what is used comes back, or why nothing is said. */
export function resetWord(way: UsageWay, now: number): string {
  const at = againAt(way);
  if (at !== null) return t("monitoring.again", { when: whenWord(at, now) });
  if (way.kind === "key") return t("monitoring.nobudget");
  return "";
}

/** What stands beside its name when it is opened. */
export function stateWords(way: UsageWay, now: number): string {
  const note = noteOf(way, now);
  if (note) return note;
  const { figure, of } = figureOf(way, now);
  return [`${figure} ${of}`.trim(), resetWord(way, now)].filter(Boolean).join(" · ");
}

export function headWords({ kind, way, other, elsewhere, act }: Head, now: number): string {
  if (!way) return t(kind === "none" ? "monitoring.head.none" : kind === "apart" ? "monitoring.head.apart" : "monitoring.head.idle");
  const name = nameOf(way).replace(" · ", "\u00a0· "); // no line begins with the dot
  const at = againAt(way);
  const when = at === null ? "" : whenWord(at, now);
  const left = leftOf(way, now) ?? 0;
  const first = (): string => {
    switch (kind) {
      case "out":
        if (way.kind === "key") return t("monitoring.head.out.key", { way: name, when });
        if (!when) return t("monitoring.head.out.open", { way: name });
        return t(left <= 0 ? "monitoring.head.out.all" : "monitoring.head.out", { way: name, when });
      case "low": {
        const out = way.windows.find((w) => w.id === way.first)?.run_out_at;
        return out ? t("monitoring.head.low", { way: name, when: whenWord(Date.parse(out), now) }) : t("monitoring.head.low.key", { way: name });
      }
      case "unknown":
        return t(way.state === "signed_out" ? "monitoring.head.signed_out" : "monitoring.head.unknown", { way: name });
      case "open":
        return t("monitoring.head.open", { way: name });
      default:
        return t("monitoring.head.ok", { way: name, left: way.spent?.budget_usd ? sumWord(Math.max(0, way.spent.budget_usd - spentOf(way))) : shareWord(left), when });
    }
  };
  const said = [first()];
  // the button beside it names the account there is to go on with
  if (other && act?.do !== "switch") said.push(t("monitoring.head.other", { way: nameOf(other) }));
  if (elsewhere) said.push(t(elsewhere.way.room === "out" ? "monitoring.head.elsewhere" : "monitoring.head.elsewhere.low", { name: elsewhere.on.name, way: nameOf(elsewhere.way) }));
  return said.join(" ");
}

/** What there is to know of one limit: how much is left, whether that lasts, and when it starts again. */
function limitWords(limit: UsageWindow, now: number): string {
  const [share, reset, out] = [shareOf(limit), timeOf(limit.resets_at), timeOf(limit.run_out_at)];
  const name = limitName(limit);
  if (!share || reset === null) return t("monitoring.tell.unread", { name });
  const left = shareWord(1 - share.used);
  const when = whenWord(reset, now);
  if (out !== null && out < reset && share.used < 1) return t("monitoring.tell.out", { name, left, out: whenWord(out, now), when });
  return t(limit.unused_pct === undefined || share.used >= 1 ? "monitoring.tell.left" : "monitoring.tell.lasts", { name, left, when });
}

/** Everything a lane keeps to itself until it is pointed at, a sentence a line. */
export function tellOf(way: UsageWay, now: number): string[] {
  const { spent } = way;
  if (spent) {
    const sum = usdOf(spentOf(way));
    const said = [spent.budget_usd === undefined ? t("monitoring.tell.spent", { sum }) : t("monitoring.tell.spent.of", { sum, budget: wholeUsdOf(spent.budget_usd) })];
    if (spent.forecast_usd !== undefined) said.push(t("monitoring.tell.ahead", { sum: usdOf(spent.forecast_usd), month: monthName(spent.month) }));
    if (spent.unpriced_calls) said.push(t("monitoring.unpriced", { n: spent.unpriced_calls }));
    return said;
  }
  if (way.engine === "muse_code") return [t("monitoring.chart.untold")];
  if (way.state !== "ok") return [noteOf(way, now)].filter(Boolean);
  return way.windows.map((w) => limitWords(w, now));
}

/** What it is called among its own: under "Paid API keys" the maker of a key is enough. */
export const calledOf = (way: UsageWay): string => (way.kind === "key" && way.provider ? t(`settings.key.provider.${way.provider}`) : nameOf(way));

/** What a lane says by itself, because the person has to know it. */
export function needWord(way: UsageWay, now: number): string {
  if (way.state === "signed_out") return t("monitoring.lanes.signed_out");
  const at = againAt(way);
  if (way.room === "out") return at === null ? t("monitoring.lanes.out.open") : t("monitoring.lanes.out", { when: soonWord(at, now) });
  if (way.room !== "low") return "";
  const out = timeOf(way.windows.find((w) => w.id === way.first)?.run_out_at);
  return out === null ? t("monitoring.lanes.low.key") : t("monitoring.lanes.low", { when: soonWord(out, now) });
}

/** The one sum of a half, in words. */
export const billWord = ({ spent, ahead }: Bill): string => (!spent ? t("monitoring.half.key.none") : ahead === null || sumWord(ahead) === sumWord(spent) ? t("monitoring.half.key.sum", { sum: sumWord(spent) }) : t("monitoring.half.key.ahead", { sum: sumWord(spent), ahead: sumWord(ahead) }));
export const worthWord = (usd: number): string => (usd > 0 ? t("monitoring.half.plan.sum", { sum: sumWord(usd) }) : t("monitoring.half.plan.none"));

export const heardWord = (said: string | undefined, now: number): string => (said ? t("monitoring.off.said", { when: agoOf(Date.parse(said), now) }) : t("monitoring.off"));
export const readWord = (way: UsageWay, now: number): string => {
  const at = readAt(way);
  return at === null ? "" : t("monitoring.foot.read", { when: agoOf(at, now) });
};

// ---------- months, and kinds of work ----------

export const monthLong = (month: string): string => dateFormat({ month: "long", year: "numeric", timeZone: "UTC" }).format(monthOf(month).from);
export const monthShort = (month: string): string => dateFormat({ month: "short", timeZone: "UTC" }).format(monthOf(month).from);
export const yearOf = (month: string): string => dateFormat({ year: "numeric", timeZone: "UTC" }).format(monthOf(month).from);

/** A sum in the measure that is shown. */
export function measured(n: number, of: Measure): string {
  return of === "calls" ? t("monitoring.foot.calls", { n }) : sumWord(n);
}

export function monthWords(m: LedgerMonth, of: Measure): string {
  const month = monthLong(m.month);
  const n = amount(m, of);
  if (!n) return t("monitoring.went.none", { month });
  if (of === "calls") return t("monitoring.went.calls.sub", { month, n: measured(n, of) });
  return t(of === "billed" ? "monitoring.went.billed.sub" : "monitoring.went.plan.sub", { month, sum: measured(n, of) });
}

/** What a call was for, as Settings' costs call it. */
export const surfaceWord = (surface: Surface | string): string => {
  // of every kind there is, the word is known: one that has none is found by the types
  const key: MessageKey = surface === "run" ? "runs.surface" : `settings.costs.surface.${surface as Exclude<Surface, "run">}`;
  const word = t(key);
  return word.charAt(0).toUpperCase() + word.slice(1);
};
