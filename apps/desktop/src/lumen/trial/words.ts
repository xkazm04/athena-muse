// How the free trial says things (docs/features/trial.md): what is left, in dollars and cents, as our service gave it
// last. What a monthly plan costs stands on its own page and nowhere in the app.

import type { TrialGrantKind, TrialPlan, TrialView, UsageTrial } from "../../lib/contract";
import { dayWord } from "../home/words";
import { dollarsOf, usdOf, wholeUsdOf } from "../locale/format";
import { t } from "../locale/t";
import { parseStamp } from "../../lib/time";

/** What is left, never said as more than it is: whole cents, rounded down. */
export function leftSum(usd: number): string {
  if (usd > 0 && usd < 0.01) return dollarsOf("<$0.01");
  return usdOf(Math.floor(usd * 100 + 1e-6) / 100);
}

export const dayOf = (stamp: string | undefined, now: number): string => {
  const at = parseStamp(stamp)?.getTime();
  return at === undefined ? "" : dayWord(at, now);
};

export const trialName = (kind: TrialGrantKind): string => t(kind === "month" ? "trial.name.month" : "trial.name");
/** What it is to the person: a paid month, or what they were given. */
export const kindOf = ({ grants }: TrialView): TrialGrantKind => (grants.some((g) => g.kind === "month") ? "month" : "gift");

/** In the bar: two words. */
export function trialBrief({ state, left_usd }: UsageTrial): string {
  if (state === "used_up" || state === "stopped" || state === "paused") return t(`trial.brief.${state}`);
  return t("trial.left", { sum: leftSum(left_usd) });
}

/** Beside its name in the panel: what is left, and of how much. */
export const trialSum = ({ left_usd, granted_usd }: UsageTrial): string => t("trial.of", { left: leftSum(left_usd), all: wholeUsdOf(granted_usd) });

/** What is up with it; the ways on stand under it by themselves when it is over. */
export function trialNote({ state }: UsageTrial): string {
  return state === "paused" ? t("codes.trial.refused.paused") : state === "stopped" ? t("codes.trial.refused.stopped") : state === "unreachable" ? t("trial.note.unread") : "";
}

/** What an answer and a page came to so far; "" while the ledger has neither. */
export function costsOf({ question, page }: TrialView): string {
  const sum = (usd: number) => (usd < 0.01 ? t("trial.cost.under", { sum: usdOf(0.01) }) : t("trial.cost.about", { sum: usdOf(usd) }));
  if (question && page) return t("trial.cost.both", { answer: sum(question.usd), page: sum(page.usd) });
  if (question) return t("trial.cost.answer", { answer: sum(question.usd) });
  return page ? t("trial.cost.page", { page: sum(page.usd) }) : "";
}

export const planWords = (plan: TrialPlan, now: number): string => t(`trial.plan.${plan.state}`, { day: dayOf(plan.until, now) });

/** How a code looks, in every language. */
export const CODE_LIKE = "ABCD-2345";

/** The codes a call on the trial ends with when the person has to find a way on. */
const ENDS: Readonly<Record<string, "used_up" | "little">> = {
  "trial.refused.used_up": "used_up",
  "trial.refused.too_little_left": "little",
};
export const endOf = (code: string | undefined): "used_up" | "little" | null => (code ? (ENDS[code] ?? null) : null);
