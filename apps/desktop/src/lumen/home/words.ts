// How Home says things (ADR 0117). She speaks in the first person, short, and names the thing itself; a number
// always stands with what it counts.

import type { MessageKey } from "../locale/en";
import { andList, clockOf, dateFormat } from "../locale/format";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { isMany, type Moment, type Thing, type Wait } from "./model";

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

/** Since when it waits; what is overdue says when it was due, and what was found when it came. */
export function sinceOf(thing: Thing, now: number): string {
  // that it is today or tomorrow is said over it already
  if (thing.kind === "day" && thing.when !== "near") return "";
  const at = thing.day ?? thing.from;
  if (at === null) return "";
  const when = thing.day === null && daysApart(at, now) === 0 ? clockOf(at) : dayWord(at, now);
  return thing.kind === "found" || thing.kind === "day" || (thing.kind === "behind" && !isMany(thing)) ? when : t(thing.kind === "overdue" ? "home.was.due" : "home.since", { when });
}

/** Which of the days a page tells of it is; a day she only drafted is told as hers. */
const dayOf = (thing: Thing) => (thing.kind === "behind" ? "behind" : (thing.when ?? "today"));
const hersOf = (thing: Thing) => (thing.drafted ? (thing.when === "tomorrow" ? "hers.tomorrow" : "hers.today") : dayOf(thing));

/** Its own words: what was written, asked or promised. */
export function nameOf(thing: Thing): string {
  if (thing.kind === "found") return t("home.found", { n: thing.n ?? 1 });
  if (isMany(thing)) return t((thing.spaces ?? 1) > 1 ? "home.behind.many" : "home.behind.many.one", { n: thing.n ?? 1, projects: t("home.behind.projects", { n: thing.spaces ?? 1 }) });
  if (thing.sealed) return t(`home.sealed.${dayOf(thing)}`, { name: thing.where?.name ?? "" });
  return said(thing.title, thing.title_code);
}

/** What holds a routine, where only the person can change it. */
const HELD: Partial<Record<NonNullable<Thing["reason"]>, MessageKey>> = {
  signed_out: "home.wait.blocked.signed_out",
  no_browser: "home.wait.blocked.no_browser",
  no_engine: "home.wait.blocked.no_engine",
  budget_reached: "home.wait.blocked.budget_reached",
};

/** Who waits for whom: what was asked for or promised says little without it. "" where nobody is named. */
export function owedOf({ owed }: Pick<Thing, "owed">): string {
  if (!owed) return "";
  const { by, to } = owed;
  if (to === undefined) return by && t("home.owed.waits", { who: by });
  if (!by) return to && t("home.owed.waits", { who: to });
  return to ? t("home.owed.between", { who: by, to }) : t("home.owed.you", { who: by });
}

/** What kind of thing it is, over its name: of what is late, who waits for it. */
export const kindOf = (thing: Wait): string => {
  if (isMany(thing)) return t("home.behind.ask");
  if (thing.kind !== "day" && thing.kind !== "behind") return owedOf(thing) || t(`home.kind.${thing.kind}`);
  const kind = t(`home.kind.day.${hersOf(thing)}`), n = thing.n ?? 1;
  return n > 1 && !thing.sealed ? t("home.kind.day.first", { kind, n }) : kind;
};

/** What she says about it. */
export function leadOf(thing: Thing): string {
  const owed = owedOf(thing);
  if (owed) return t("home.owed.lead", { owed });
  if (thing.tried) return t("home.wait.tried");
  if (isMany(thing)) return t("home.behind.ask");
  if (thing.sealed) return t("home.sealed.lead");
  if (thing.kind === "day" || thing.kind === "behind") return t(`home.wait.${hersOf(thing)}`, { n: thing.n ?? 1 });
  if (thing.kind === "ask") return t("home.wait.ask", { n: thing.n ?? 1 });
  return t((thing.reason && HELD[thing.reason]) || (`home.wait.${thing.kind}` as MessageKey));
}

/** What she did and found since they were here last, and how much waits; "nothing" is said too. */
export function stateOf(news: number, waits: number): string {
  const fresh = news ? `${t("home.state.new", { n: news })} ` : "";
  return fresh + (waits ? t("home.state.waits", { n: waits }) : t("home.state.calm"));
}

/** All there is, and how much waits: the number she says everywhere. */
export function allOf(projects: number, needs: number, waits: number): string {
  const all = [projects ? t("home.far.n", { n: projects }) : "", needs ? t("home.far.once", { n: needs }) : ""].filter(Boolean);
  return (all.length ? `${t("home.far.all", { list: andList(all) })} ` : "") + stateOf(0, waits);
}

export function helloOf(now: number, name: string): string {
  const h = new Date(now).getHours();
  const hello = t(h >= 5 && h < 12 ? "home.hello.morning" : h >= 12 && h < 18 ? "home.hello.day" : "home.hello.evening");
  return name ? t("home.hello.to", { hello, name }) : t("home.hello", { hello });
}

/** What happened, in a word or two. "" where the thing's own name says it. */
export function deedOf(m: Moment, now: number): string {
  const n = m.n ?? 1;
  const owed = owedOf(m);
  if (owed) return t("home.owed.mark", { owed });
  switch (m.kind) {
    case "worked":
      return t(`home.mark.worked.${m.how ?? "done"}`);
    case "found":
      return t(m.came ? "home.mark.found.it" : "home.mark.found", { n });
    case "sent":
    case "night":
      return t(`home.mark.${m.kind}`, { n });
    case "forgets":
      return t("home.mark.forgets", { when: dayWord(m.at, now) });
    case "event":
    case "day":
      return "";
    default:
      return t(`home.mark.${m.kind}` as MessageKey);
  }
}

/** What came of it where that is known, as how her answer begins; else what it was about. */
export function titleOf(m: Moment): string {
  if (m.kind !== "day") return m.came ?? said(m.title, m.title_code);
  if (m.sealed) return t("home.mark.day.sealed");
  if (m.drafted) return t("home.mark.day.hers", { name: m.title });
  return (m.n ?? 1) > 1 ? t("home.mark.day", { name: m.title, n: m.n! - 1 }) : m.title;
}

/** Both, where the name of its place stands beside them: a need is what it is called, and is not said twice. */
export function tellOf(m: Moment, now: number): { deed: string; title: string } {
  const [deed, title] = [deedOf(m, now), titleOf(m)];
  return deed && title === m.where?.name ? { deed: deed.replace(/:$/, ""), title: "" } : { deed, title };
}

/** All of it, for who asks: what happened, what came of it, and what it was about. */
export function wholeOf(m: Moment, now: number): string {
  const about = m.came && m.title ? `(${said(m.title, m.title_code)})` : "";
  return [deedOf(m, now), titleOf(m), about].filter(Boolean).join(" ");
}

/** An hour of the day alone, as the page's own clock has it: "6 AM", "Noon". */
export const hourWord = (hour: number): string => (hour === 12 ? t("home.noon") : dateFormat({ hour: "numeric" }).format(new Date(2026, 0, 1, hour)));

/** When: "09:30", "yesterday, 09:30", or the day alone where no hour is known. "" of what says its day itself. */
export function whenOf(m: Moment, now: number): string {
  if (m.kind === "forgets") return "";
  if (m.day !== null) return dayWord(m.day, now);
  const time = clockOf(m.at);
  return daysApart(m.at, now) === 0 ? time : t("home.on", { day: dayWord(m.at, now), time });
}
