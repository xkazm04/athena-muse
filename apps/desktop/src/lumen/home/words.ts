// How Home says things (ADR 0117). She speaks in the first person, short, and names the thing itself; a number
// always stands with what it counts.

import type { MessageKey } from "../locale/en";
import { andList, clockOf, dateFormat } from "../locale/format";
import { said } from "../locale/said";
import { t } from "../locale/t";
import type { Moment, Thing } from "./model";

const DAY = 86_400_000;

/** Whole days between two moments on this computer's calendar: 0 the same day, 1 the day before. */
export function daysApart(from: number, to: number): number {
  const start = (at: number) => new Date(at).setHours(0, 0, 0, 0);
  return Math.round((start(to) - start(from)) / DAY);
}

/** A day near now, as people name it: yesterday, tomorrow, Friday, 12 December. */
export function dayWord(at: number, now: number): string {
  const ago = daysApart(at, now);
  if (ago === 0) return t("home.today");
  if (ago === 1) return t("home.yesterday");
  if (ago === -1) return t("home.tomorrow");
  if (Math.abs(ago) < 7) return dateFormat({ weekday: "long" }).format(at);
  return dateFormat({ day: "numeric", month: "long" }).format(at);
}

/** Since when it waits; what is overdue says when it was due. */
export function sinceOf(thing: Thing, now: number): string {
  const at = thing.day ?? thing.from;
  if (at === null) return "";
  const when = thing.day === null && daysApart(at, now) === 0 ? clockOf(at) : dayWord(at, now);
  return t(thing.kind === "overdue" ? "home.was.due" : "home.since", { when });
}

/** Its own words: what was written, asked or promised. */
export function nameOf(thing: Thing): string {
  if (thing.kind === "found") return t("home.found", { n: thing.n ?? 1 });
  return said(thing.title, thing.title_code);
}

/** What holds a routine, where only the person can change it. */
const HELD: Partial<Record<NonNullable<Thing["reason"]>, MessageKey>> = {
  signed_out: "home.wait.blocked.signed_out",
  no_browser: "home.wait.blocked.no_browser",
  no_engine: "home.wait.blocked.no_engine",
  budget_reached: "home.wait.blocked.budget_reached",
};

/** What she says about it. */
export function leadOf(thing: Thing): string {
  if (thing.tried) return t("home.wait.tried");
  if (thing.kind === "ask") return t("home.wait.ask", { n: thing.n ?? 1 });
  return t((thing.reason && HELD[thing.reason]) || (`home.wait.${thing.kind}` as MessageKey));
}

/** What she did and found since they were here last, and how much waits; "nothing" is said too. */
export function stateOf(news: number, waits: number): string {
  const fresh = news ? `${t("home.state.new", { n: news })} ` : "";
  return fresh + (waits ? t("home.state.waits", { n: waits }) : t("home.state.calm"));
}

/** All there is, and how much of it waits. */
export function allOf(projects: number, needs: number, waiting: number): string {
  if (!projects && !needs) return t("home.far.none");
  const all = [projects ? t("home.far.n", { n: projects }) : "", needs ? t("home.far.once", { n: needs }) : ""].filter(Boolean);
  const waits = !waiting ? t("home.state.calm") : projects + needs === 1 ? t("home.far.it") : t("home.far.need", { n: waiting });
  return `${t("home.far.all", { list: andList(all) })} ${waits}`;
}

export function helloOf(now: number, name: string): string {
  const h = new Date(now).getHours();
  const hello = t(h >= 5 && h < 12 ? "home.hello.morning" : h >= 12 && h < 18 ? "home.hello.day" : "home.hello.evening");
  return name ? t("home.hello.to", { hello, name }) : t("home.hello", { hello });
}

/** What happened, in a word or two. "" where the thing's own name says it. */
export function deedOf(m: Moment): string {
  const n = m.n ?? 1;
  switch (m.kind) {
    case "worked":
      return t(`home.mark.worked.${m.how ?? "done"}`);
    case "found":
    case "sent":
    case "night":
      return t(`home.mark.${m.kind}`, { n });
    case "event":
      return "";
    default:
      return t(`home.mark.${m.kind}` as MessageKey);
  }
}

export const titleOf = (m: Moment): string => said(m.title, m.title_code);

/** When: "09:30", "yesterday, 09:30", or the day alone where no hour is known or it says nothing. */
export function whenOf(m: Moment, now: number): string {
  if (m.day !== null || m.kind === "forgets") return dayWord(m.day ?? m.at, now);
  const time = clockOf(m.at);
  return daysApart(m.at, now) === 0 ? time : t("home.on", { day: dayWord(m.at, now), time });
}
