// How she says what stands on her page (ADR NEXT-sp). She speaks in the first person, as on Home; a number stands with what
// it counts, and what is not known is said.

import type { AloneItem, Card, MemoryRow, SpaceSummary } from "../../../lib/contract";
import type { Exchange } from "../../../spread/model";
import { dayWord, daysApart } from "../../home/words";
import type { MessageKey } from "../../locale/en";
import { clockOf, dateFormat } from "../../locale/format";
import { said } from "../../locale/said";
import { t } from "../../locale/t";
import { ago, firstLine } from "../load";
import { came, type Group, matters, noonOf, partsOf } from "./model";

/** A day as a page is headed: "Sunday, 28 December", with the year when it is another one. */
export function dayTitle(key: string, now: number): string {
  const at = noonOf(key);
  const year = new Date(at).getFullYear() !== new Date(now).getFullYear();
  return dateFormat({ weekday: "long", day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}) }).format(at);
}
/** A day near now as people name it; it begins a line, so it begins large. */
export function dayName(key: string, now: number): string {
  const word = dayWord(noonOf(key), now);
  return word.charAt(0).toLocaleUpperCase() + word.slice(1);
}
/** The days of a stretch: "4 November – 28 December", with the years where they are not this one. */
export function stretch(from: string, to: string, now: number): string {
  const year = new Date(noonOf(from)).getFullYear() !== new Date(now).getFullYear();
  return dateFormat({ day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}) }).formatRange(noonOf(from), noonOf(to));
}

/** When, on its own: "09:30" today, "yesterday", "12 December". */
export function whenWord(iso: string, now: number): string {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? "" : daysApart(at, now) === 0 ? clockOf(at) : dayWord(at, now);
}

const BY: Record<NonNullable<MemoryRow["by"]>, MessageKey> = {
  person: "athena.by.person",
  athena: "athena.by.athena",
  twin: "athena.by.twin",
  agent: "athena.by.agent",
  device: "athena.by.device",
};
/** Where a fact came from, and when: "You told me · 3 days ago". */
export function originOf(row: MemoryRow): string {
  const by = row.by ? (row.by === "device" && row.device ? t("athena.by.device.named", { device: row.device }) : t(BY[row.by])) : "";
  return [by, ago(row.created), row.edited ? t("athena.edited") : ""].filter(Boolean).join(" · ");
}

/** Who else finds what was kept from the talk outside any project: in a few words, and whole. Null for any other memory. */
export function whoFinds(row: MemoryRow, spaces: readonly SpaceSummary[]): { mark: string; whole: string } | null {
  if (row.personal) return { mark: t("athena.who.personal"), whole: t("athena.who.personal.whole") };
  if (row.about === undefined) return null;
  const name = spaces.find((s) => s.id === row.about)?.name ?? t("athena.who.project");
  return { mark: t("athena.who.about", { name }), whole: t("athena.who.about.whole", { name }) };
}

/** What she did, and what came of it, in one sentence: in the window's language where the daemon names it by a code. */
export const whatOf = (item: AloneItem): string => said(item.what, item.what_code);

/** So much of a day is told in a project's line, in the order of `PARTS`; opened, all of it is there. */
const TOLD = 2;
/** What a day held in one project, in one line: the thing itself where there is one alone, and else how many of what. */
export function lineOf(group: Group): { needs: string; rest: string } {
  const only = came(group.did);
  if (only.length === 1 && !group.facts.length && !group.cards.length && !group.talk.length) {
    const words = whatOf(only[0]!);
    return only[0]!.outcome === "waiting" ? { needs: words, rest: "" } : { needs: "", rest: words };
  }
  const all = partsOf(group).map(({ part, n }) => ({ part, words: t(`athena.line.${part}`, { n }) }));
  const say = (some: typeof all) => some.map((p) => p.words).join(" · ");
  return { needs: say(all.filter((p) => p.part === "waiting")), rest: say(all.filter((p) => p.part !== "waiting").slice(0, TOLD)) };
}

/** What tells most of a day she wrote no page about: a few things as the daemon worded them. */
export const tellingOf = (did: readonly AloneItem[], most: number): AloneItem[] => matters(came(did)).slice(0, most);

/** An exchange in one line: what was asked, or that she spoke first. */
export const askedOf = (x: Exchange): string => firstLine(x.person?.text) || t("athena.talk.first");

const VERDICT: Record<Card["state"], MessageKey> = { approved: "athena.card.approved", declined: "athena.card.declined", superseded: "athena.card.superseded", waiting: "athena.card.waiting" };
export const verdictOf = (card: Card): string => t(VERDICT[card.state]);
