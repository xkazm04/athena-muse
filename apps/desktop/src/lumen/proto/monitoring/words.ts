// How Monitoring says things (ADR NEXT-sp). What a way, a limit and a moment are called is the bar's to say
// (around/words.ts); here is what this page says beyond that: how much is left, and the one thing that matters now.

import type { LedgerMonth, Surface, UsageWay } from "../../../lib/contract";
import { hereOn, monthOf, readAt } from "../../around/model";
import { agoOf, nameOf, noteOf, whenWord } from "../../around/words";
import { andList, dateFormat, dollarsOf, lengthOf, numberFormat, usdOf, wholeUsdOf } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { againAt, amount, DAY, HOUR, type Head, leftOf, limited, type Measure } from "./model";

export const shareWord = (of: number): string => numberFormat({ style: "percent", maximumFractionDigits: 0 }).format(of);

/** A sum at a glance: cents tell nothing of a hundred dollars, and parts of a cent nothing at all. */
export const sumWord = (usd: number): string => (usd >= 100 ? wholeUsdOf(Math.round(usd)) : usd > 0 && usd < 0.01 ? dollarsOf("<$0.01") : usdOf(usd));

/** A length of time as people say it: "3 days", "14 hr". */
export function spanWord(ms: number): string {
  if (ms >= 2 * DAY) return numberFormat({ style: "unit", unit: "day", unitDisplay: "long", maximumFractionDigits: 0 }).format(ms / DAY);
  return lengthOf(ms >= HOUR ? Math.round(ms / HOUR) * 60 : Math.max(1, Math.round(ms / 60_000)));
}

/** The figure a way is seen by from afar, and what it is a figure of. */
export function figureOf(way: UsageWay, now: number): { figure: string; of: string } {
  const left = leftOf(way, now);
  const { spent } = way;
  if (spent) {
    const sum = spent.spent_usd + spent.held_usd;
    if (spent.budget_usd === undefined) return { figure: sumWord(sum), of: t("pp.monitoring.spent") };
    return { figure: sumWord(Math.max(0, spent.budget_usd - sum)), of: t("pp.monitoring.left.budget", { budget: wholeUsdOf(spent.budget_usd) }) };
  }
  if (way.kind === "local") return { figure: "∞", of: t("pp.monitoring.free") };
  return left === null ? { figure: "?", of: t("pp.monitoring.unknown") } : { figure: shareWord(left), of: t("pp.monitoring.left") };
}

/** Its name, and apart from it the person's own word for the account. */
export function calledOf(way: UsageWay): { name: string; account: string } {
  const whole = nameOf(way);
  const account = way.name ?? "";
  return { name: account && whole.endsWith(` · ${account}`) ? whole.slice(0, -account.length - 3) : whole, account };
}

/** Under it: when what is used comes back, or why nothing is said. */
export function resetWord(way: UsageWay, now: number): string {
  const at = againAt(way);
  if (at !== null) return t("pp.monitoring.again", { when: whenWord(at, now) });
  if (way.kind === "key") return t("pp.monitoring.nobudget");
  return "";
}

/** What stands beside its name when it is opened. */
export function stateWords(way: UsageWay, now: number): string {
  const note = noteOf(way, now);
  if (note) return note;
  const { figure, of } = figureOf(way, now);
  if (way.kind === "local") return t("pp.monitoring.chart.local");
  return [`${figure} ${of}`, resetWord(way, now)].filter(Boolean).join(" · ");
}

export function headWords({ kind, way, other, elsewhere, act }: Head, now: number): string {
  if (!way) return t(kind === "none" ? "pp.monitoring.head.none" : "pp.monitoring.head.idle");
  const name = nameOf(way);
  const at = againAt(way);
  const when = at === null ? "" : whenWord(at, now);
  const left = leftOf(way, now) ?? 0;
  const first = (): string => {
    switch (kind) {
      case "out":
        if (way.kind === "key") return t("pp.monitoring.head.out.key", { way: name, when });
        if (!when) return t("pp.monitoring.head.out.open", { way: name });
        return t(left <= 0 ? "pp.monitoring.head.out.all" : "pp.monitoring.head.out", { way: name, when });
      case "low": {
        const out = way.windows.find((w) => w.id === way.first)?.run_out_at;
        return out ? t("pp.monitoring.head.low", { way: name, when: whenWord(Date.parse(out), now) }) : t("pp.monitoring.head.low.key", { way: name });
      }
      case "unknown":
        return t(way.state === "signed_out" ? "pp.monitoring.head.signed_out" : "pp.monitoring.head.unknown", { way: name });
      case "free":
        return t("pp.monitoring.head.free", { way: name });
      case "open":
        return t("pp.monitoring.head.open", { way: name });
      default:
        return t("pp.monitoring.head.ok", { way: name, left: way.kind === "key" ? figureOf(way, now).figure : shareWord(left), when });
    }
  };
  const said = [first()];
  // the button beside it names the account there is to go on with
  if (other && act?.do !== "switch") said.push(t("pp.monitoring.head.other", { way: nameOf(other) }));
  if (elsewhere) said.push(t(elsewhere.way.room === "out" ? "pp.monitoring.head.elsewhere" : "pp.monitoring.head.elsewhere.low", { name: elsewhere.on.name, way: nameOf(elsewhere.way) }));
  return said.join(" ");
}

/** One line for who listens. */
export const sayWay = (way: UsageWay, now: number): string => {
  const { figure, of } = figureOf(way, now);
  const known = limited(way) && leftOf(way, now) === null ? t("pp.monitoring.unknown") : way.kind === "local" ? of : `${figure} ${of}`;
  const again = resetWord(way, now);
  return again ? t("pp.monitoring.say", { left: known, again }) : known;
};

export const heardWord = (said: string | undefined, now: number): string => (said ? t("pp.monitoring.off.said", { when: agoOf(Date.parse(said), now) }) : t("pp.monitoring.off"));
export const hereName = (name: string): string => t("pp.monitoring.here", { name });
export const readWord = (way: UsageWay, now: number): string => {
  const at = readAt(way);
  return at === null ? "" : t("pp.monitoring.foot.read", { when: agoOf(at, now) });
};

// ---------- months, and kinds of work ----------

export const monthLong = (month: string): string => dateFormat({ month: "long", year: "numeric", timeZone: "UTC" }).format(monthOf(month).from);
export const monthShort = (month: string): string => dateFormat({ month: "short", timeZone: "UTC" }).format(monthOf(month).from);
export const yearOf = (month: string): string => dateFormat({ year: "numeric", timeZone: "UTC" }).format(monthOf(month).from);

/** A sum in the measure that is shown. */
export function measured(n: number, of: Measure): string {
  return of === "calls" ? t("pp.monitoring.foot.calls", { n }) : sumWord(n);
}

export function monthWords(m: LedgerMonth, of: Measure): string {
  const month = monthLong(m.month);
  const n = amount(m, of);
  if (!n) return t("pp.monitoring.went.none", { month });
  if (of === "calls") return t("pp.monitoring.went.calls.sub", { month, n: measured(n, of) });
  return t(of === "billed" ? "pp.monitoring.went.billed.sub" : "pp.monitoring.went.plan.sub", { month, sum: measured(n, of) });
}

/** What this month came to, for the foot: billed first, then what the plans were worth. */
export function monthBrief(m: LedgerMonth, now: number): string {
  const month = dateFormat({ month: "long", timeZone: "UTC" }).format(now);
  if (!m.calls) return t("pp.monitoring.foot.month", { month, sum: t("pp.monitoring.foot.none") });
  const parts = [m.cost_usd > 0 ? t("pp.monitoring.foot.billed", { sum: t("settings.est", { value: sumWord(m.cost_usd) }) }) : t("pp.monitoring.foot.nothing")];
  parts.push(m.plan_usd ? t("pp.monitoring.foot.plan", { sum: t("settings.est", { value: sumWord(m.plan_usd) }) }) : t("pp.monitoring.foot.calls", { n: m.calls }));
  return t("pp.monitoring.foot.month", { month, sum: andList(parts) });
}

/** What a call was for, as Settings' costs call it. */
export const surfaceWord = (surface: Surface | string): string => {
  const word = t((surface === "run" ? "runs.surface" : `settings.costs.surface.${surface}`) as MessageKey);
  return word.charAt(0).toUpperCase() + word.slice(1);
};

/** Of this computer's ways: whether what is set here has a say in it. */
export const setHere = (way: UsageWay): boolean => hereOn(way) !== undefined;
