// How she says what is in her book (ADR NEXT-sp). She speaks in the first person, as on Home; a number stands with what
// it counts, and what is not known is said.

import type { AloneItem, MemoryRow, SettingsView } from "../../../lib/contract";
import type { MessageKey } from "../../locale/en";
import { clockOf, dateFormat } from "../../locale/format";
import { said } from "../../locale/said";
import { t } from "../../locale/t";
import { dayWord, daysApart } from "../../home/words";
import { CALM, toneName } from "../../setup/tone";
import { ago } from "../../places/load";
import { dayKey, noonOf } from "./model";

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
/** The days of a stretch: "4 November – 28 December". */
export const stretch = (from: string, to: string): string => dateFormat({ day: "numeric", month: "long" }).formatRange(noonOf(from), noonOf(to));

/** Of today and yesterday the clock is enough where the day stands over it. */
export const hourOfDay = (iso: string): string => clockOf(iso);
/** When, on its own: "09:30" today, "yesterday", "12 December". */
export function whenWord(iso: string, now: number): string {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? "" : daysApart(at, now) === 0 ? clockOf(at) : dayWord(at, now);
}

const BY: Record<NonNullable<MemoryRow["by"]>, MessageKey> = {
  person: "pp.book.by.person",
  athena: "pp.book.by.athena",
  twin: "pp.book.by.twin",
  agent: "pp.book.by.agent",
  device: "pp.book.by.device",
};
/** Where a fact came from, and when: "You told me · 3 days ago". */
export function originOf(fact: MemoryRow): string {
  const by = fact.by ? (fact.by === "device" && fact.device ? t("pp.book.by.device.named", { device: fact.device }) : t(BY[fact.by])) : "";
  return [by, ago(fact.created), fact.edited ? t("pp.book.edited") : ""].filter(Boolean).join(" · ");
}

/** What she did, and what came of it, in one sentence: in the window's language where the daemon names it by a code. */
export const whatOf = (item: AloneItem): string => said(item.what, item.what_code);

/** So many things on a day: "Today I did 3 things." */
export function didLine(n: number, key: string, now: number): string {
  return t(key === dayKey(now) ? "pp.book.did.today" : "pp.book.did.day", { n, day: dayName(key, now) });
}

/** The manner she has with the person, by its name. */
export const mannerOf = (view: SettingsView | null): string => toneName(view?.tone?.writing ?? CALM);
