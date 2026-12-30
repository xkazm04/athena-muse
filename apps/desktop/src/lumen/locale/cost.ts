// What a set of model calls came to, in words (ADR NEXT-ae): money billed on the person's keys first, plan use
// apart as what it would be worth at list prices, the free trial as what it took of the gift, calls with no known price said and never shown as $0. Every
// place that shows a sum of calls words it here.

import type { EngineId, LedgerRow, LedgerTotals } from "../../lib/contract";
import { comma, dollarsOf, usdOf } from "./format";
import { t } from "./t";

/** A sum at list prices: two decimals, up to four under a dollar, and a floor under the fourth; `est` tags it. */
export function money(n: number, est = false): string {
  const text = n > 0 && n < 0.0001 ? dollarsOf("<$0.0001") : usdOf(n, { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 });
  return est ? t("settings.est", { value: text }) : text;
}

/** The billed figure on its own: a sum, "Nothing billed", or "No known price" when no billed call had one. */
export function billedFigure(x: LedgerTotals): string {
  if (x.cost_usd > 0) return money(x.cost_usd, x.cost_estimated);
  return t(x.unpriced ? "settings.money.noPrice" : "settings.money.nothing");
}

function unbilled(x: LedgerTotals): string[] {
  const parts: string[] = [];
  if (x.plan_usd) parts.push(t("settings.money.plan", { cost: money(x.plan_usd) }));
  else if (x.plan_calls) parts.push(t("settings.money.planCalls", { n: x.plan_calls }));
  if (x.gift_calls) parts.push(t("settings.money.gift", { cost: money(x.gift_usd ?? 0, true) }));
  if (x.unpriced) parts.push(t("settings.money.unpriced", { n: x.unpriced }));
  return parts;
}

/** What stands beside the billed figure: plan use, the free trial and unpriced calls; empty when there are none. */
export const apartWords = (x: LedgerTotals): string => unbilled(x).join(comma());

/** The billed part in words, for where there is no room for the rest. */
export const billedWords = (x: LedgerTotals): string => (x.cost_usd > 0 ? t("settings.money.billed", { cost: billedFigure(x) }) : billedFigure(x));

/** The whole of it in one line, billed first. */
export function costWords(x: LedgerTotals): string {
  const billed = x.cost_usd > 0 || !x.unpriced ? [billedWords(x)] : [];
  return [...billed, ...unbilled(x)].join(comma());
}

/** One call's cost. `metered` is the daemon's list of engines billed on the person's keys (GET /spend). */
export function callCost(row: LedgerRow, metered: readonly EngineId[]): string {
  if (row.engine === "athena_trial") return row.cost_usd ? t("settings.money.gift", { cost: money(row.cost_usd, true) }) : t("settings.money.notBilled");
  if (!metered.includes(row.engine)) return row.cost_usd ? t("settings.money.worth", { cost: money(row.cost_usd) }) : t("settings.money.notBilled");
  if (row.cost_usd !== undefined) return money(row.cost_usd, row.cost_estimated);
  // as the daemon counts unpriced: not a call that failed before any answer, nor a check of a key
  const answered = row.input_tokens !== undefined || row.output_tokens !== undefined || (row.ok && row.surface !== "probe");
  return t(answered ? "settings.money.noPrice" : "settings.money.notBilled");
}
