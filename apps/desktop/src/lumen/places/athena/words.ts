// How she says what stands on her page (ADR NEXT-sp). She speaks in the first person, as on Home; a number stands with what
// it counts, and what is not known is said.

import type { AloneItem, Card, MemoryRow, SpaceSummary } from "../../../lib/contract";
import type { Exchange } from "../../../spread/model";
import { dayWord } from "../../home/words";
import type { MessageKey } from "../../locale/en";
import { clockOf, dateFormat } from "../../locale/format";
import { said } from "../../locale/said";
import { t } from "../../locale/t";
import { ago as lately, firstLine } from "../load";
import { came, dayKey, type Group, matters, noonOf, type Part, partsOf } from "./model";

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

const yearOf = (iso: string): { year?: "numeric" } => (new Date(iso).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" });
/** The day of something kept: "14 Nov", with the year when it is another one. */
export const dated = (iso: string): string => dateFormat({ day: "numeric", month: "short", ...yearOf(iso) }).format(Date.parse(iso));
/** The same with its hour. */
export const stamped = (iso: string): string => dateFormat({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", ...yearOf(iso) }).format(Date.parse(iso));
/** How long ago, and of another year its day: what is kept here is kept for years. */
export const ago = (iso: string): string => (yearOf(iso).year && Date.now() - Date.parse(iso) > 7 * 86_400_000 ? dated(iso) : lately(iso));

/** When on the day `key`: "09:30", and "Sunday, 22:40" for the evening before, which its page tells too. */
export function whenOn(iso: string, key: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  return dayKey(at) === key ? clockOf(at) : `${dateFormat({ weekday: "long" }).format(at)}, ${clockOf(at)}`;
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

/** A few words that stand on one row or go to the next together, such as "we talked 3 times". */
export const whole = (words: string): string => words.replaceAll(" ", "\u00a0");

/** Between two of them: it stays with the first, so that no row begins with it. */
export const DOT = "\u00a0· ";

/** So much of a day is told in a project's line, in the order of `PARTS`; opened, all of it is there. */
const TOLD = 2;
function partWords({ part, n, names }: Parts[number], did: readonly AloneItem[]): string {
  const acted = did.filter((i) => i.kind === "action" && i.outcome === "ok");
  if (part === "acted" && acted.length === 1) return whatOf(acted[0]!);
  if (!names.length || !hasNames(part)) return part === "unknown" ? t(`athena.line.${part}`, { n }) : whole(t(`athena.line.${part}`, { n }));
  // the first of them is named, and the others are counted
  const what = names.length > 1 ? t("athena.days.projects.more", { names: names[0]!, n: names.length - 1 }) : names[0]!;
  return t(`athena.line.${part}.of`, { what });
}
const OF = ["waiting", "unknown", "failed", "built", "going", "found", "learned", "kept"] as const;
const hasNames = (part: Part): part is (typeof OF)[number] => (OF as readonly Part[]).includes(part);
type Parts = ReturnType<typeof partsOf>;
/** What a day held in one project, in one line: what waits for the person, what came of it, and what did not work; the
 *  thing itself where there is one alone. */
export function lineOf(group: Group): { needs: string; rest: string } {
  const only = came(group.did);
  const one = only.length === 1 && !group.facts.length && !group.cards.length && !group.talk.length ? only[0]! : null;
  if (one?.outcome === "ok" && one.kind !== "run") return { needs: "", rest: whatOf(one) };
  const [waits, rest] = [true, false].map((is) => partsOf(group).filter((p) => (p.part === "waiting") === is)) as [Parts, Parts];
  const wrong = rest.find((p) => p.part === "failed" || p.part === "unknown");
  const good = rest.filter((p) => p !== wrong).slice(0, waits.length || wrong ? 1 : TOLD);
  const say = (some: Parts) => some.map((p) => partWords(p, group.did)).join(DOT);
  return { needs: say(waits), rest: say(wrong && !waits.length ? [...good, wrong] : good.length || !wrong ? good : [wrong]) };
}

/** What tells most of a day she wrote no page about: a few things as the daemon worded them. */
export const tellingOf = (did: readonly AloneItem[], most: number): AloneItem[] => matters(came(did)).slice(0, most);

/** An exchange in one line: what was asked, or that she spoke first. */
export const askedOf = (x: Exchange): string => firstLine(x.person?.text) || t("athena.talk.first");

const VERDICT: Record<Card["state"], MessageKey> = { approved: "athena.card.approved", declined: "athena.card.declined", superseded: "athena.card.superseded", waiting: "athena.card.waiting" };
export const verdictOf = (card: Card): string => t(VERDICT[card.state]);
