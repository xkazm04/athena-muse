// How the page of the projects says things (ADR NEXT-sp): in the first person where it is her judgement.

import { dateFormat } from "../../locale/format";
import { t } from "../../locale/t";
import { daysApart, dayWord } from "../../home/words";
import type { FirstAsk, Item, Sum } from "./model";

/** So long a day and a month say when it was; before that the year has to stand with it. */
const YEAR_DAYS = 300;

/** When, as near as it matters from here: "today", "12 December", "May 2024". */
export function whenWord(at: number, now: number): string {
  return daysApart(at, now) < YEAR_DAYS ? dayWord(at, now) : dateFormat({ month: "long", year: "numeric" }).format(at);
}

/** How its life stands, in a few words. */
export function lifeWord(item: Item, now: number): string {
  if (item.life === "over") return t(item.space.phase === "delivered" ? "portfolio.over.delivered" : "portfolio.over.closed", { when: whenWord(item.used, now) });
  const days = daysApart(item.used, now);
  if (item.life === "asleep") return t("portfolio.asleep.since", { when: whenWord(item.used, now) });
  return days <= 0 ? t("portfolio.used.today") : t("portfolio.used", { when: whenWord(item.used, now) });
}

/** What waits there and what is new, in as few words as there are. */
export const waitWord = (item: Pick<Item, "waits">): string => (item.waits ? t("portfolio.waits", { n: item.waits }) : "");
export const newWord = (item: Pick<Item, "finds">): string => (item.finds ? t("portfolio.new", { n: item.finds }) : "");

/** What she says of all of them. */
export function sumWord({ open, waiting }: Sum): string {
  const all = t("portfolio.sum.open", { n: open });
  return `${all} ${waiting ? t("portfolio.sum.waiting", { n: waiting }) : t("portfolio.sum.calm")}`;
}

/** Her sentence, or what stands in its place while there is none. */
export const standWord = (item: Item): string => item.stand || t("portfolio.unread");

/** How she opens the talk, after her sentence: out of what the page knows, and with what could be done next. `first` is
 *  what waits longest or matters most, by its own name. */
export function openWord(item: Item, now: number, first: string): string {
  const fresh = item.finds ? `${t("portfolio.say.new", { n: item.finds })} ` : "";
  if (item.waits) return fresh + (first ? t("portfolio.say.waits", { n: item.waits, first: first.replace(/[.\s]+$/, "") }) : t("portfolio.say.waits.n", { n: item.waits }));
  if (item.life === "over") return fresh + t("portfolio.say.over", { when: whenWord(item.used, now) });
  if (!item.stand) return fresh + t("portfolio.say.unread");
  if (item.life === "asleep") return fresh + t("portfolio.say.asleep", { when: whenWord(item.used, now) });
  const step = item.steps[item.now]?.text;
  return fresh + (step ? t("portfolio.say.next", { step }) : t("portfolio.say.calm"));
}

export const groupWord = (name: string): string => name || t("portfolio.group.none");

/** One of the first questions, in the person's words: it is sent as it stands. */
export function askWord(ask: FirstAsk, item: Item): string {
  const step = item.steps[item.now]?.text ?? "";
  return ask === "step" ? t("portfolio.ask.step", { step }) : t(`portfolio.ask.${ask}`);
}

/** The road as a screen reader hears it. */
export function roadWord(item: Item): string {
  if (!item.steps.length) return t("portfolio.road.none");
  const now = item.steps[item.now]?.text;
  const done = t("portfolio.road.done", { n: item.done, all: item.steps.length });
  return now ? `${done} ${t("portfolio.road.now", { step: now })}` : done;
}
