// What the three versions of her book are made of (ADR NEXT-sp): her days, each with the page she wrote, what she did on
// her own and what she learned of the person on it. Arithmetic over what the daemon answered; it reads nothing itself.

import type { AloneItem, ForgottenRow, JournalDay, MemoryRow } from "../../../lib/contract";
import { fold } from "../../../lib/find";

const DAY = 86_400_000;

export interface Paged<T> {
  rows: T[];
  more: boolean;
}

/** A day of the person's own calendar, as the daemon names one: 2026-12-28. */
export function dayKey(at: number): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
/** The noon of that day here: safe from both changes of the clocks. */
export function noonOf(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 12).getTime();
}
/** The day so many days after another one; before it when `by` is negative. */
export const dayAfter = (key: string, by: number): string => dayKey(noonOf(key) + by * DAY);
/** Whole days from one day to a later one. */
export const daysBetween = (from: string, to: string): number => Math.round((noonOf(to) - noonOf(from)) / DAY);

/** When a page is due: its hour (`journal_hour`), and the hour the person's day begins at. */
export interface PageHours {
  hour: number;
  starts: number;
}
/** The daemon's own, until its settings are read (usage/params.py). */
export const PAGE_HOURS: PageHours = { hour: 21, starts: 8 };

/** The hour of a page on the clock of its day; one before the day begins is that of the night after it. */
const dueOf = (key: string, { hour, starts }: PageHours): number => new Date(noonOf(hour < starts ? dayAfter(key, 1) : key)).setHours(hour, 0, 0, 0);
/** From when to when the page of a day tells: from the hour of the page before it to its own (portfolio/journal.py). */
export const spanOf = (key: string, hours: PageHours): { from: number; to: number } => ({ from: dueOf(dayAfter(key, -1), hours), to: dueOf(key, hours) });
/** The day whose page tells of a moment: what happens later in the evening is told by the next one. */
export function pageDayOf(at: number, hours: PageHours): string {
  const key = dayKey(at);
  const { from, to } = spanOf(key, hours);
  return at < from ? dayAfter(key, -1) : at >= to ? dayAfter(key, 1) : key;
}

/** How something she knows changed on a day: she kept it, it took the place of something, it holds always since, or she
 *  let it go. */
export type How = "kept" | "changed" | "agreed" | "gone";
export interface Learned {
  key: string;
  at: number;
  how: How;
  fact: MemoryRow | ForgottenRow;
}

export interface Day {
  key: string;
  page: JournalDay | null;
  /** The newest first, as the daemon has them. */
  did: AloneItem[];
  learned: Learned[];
  /** Today, what came after the hour of its page: the page of tomorrow tells it. */
  later: { did: AloneItem[]; learned: Learned[] };
}
export const emptyDay = (key: string): Day => ({ key, page: null, did: [], learned: [], later: { did: [], learned: [] } });
/** All of a day, what its page came too early for with it. */
export const didOn = (day: Day | undefined): AloneItem[] => (day ? [...day.later.did, ...day.did] : []);
export const learnedOn = (day: Day | undefined): Learned[] => (day ? [...day.later.learned, ...day.learned] : []);

export interface Told {
  pages: readonly JournalDay[];
  did: readonly AloneItem[];
  facts: readonly MemoryRow[];
  gone: readonly ForgottenRow[];
}

export const howOf = (fact: MemoryRow): How => (fact.always ? "agreed" : fact.was ? "changed" : "kept");

/** What was learned, the newest first. A fact that was let go is told on the day it went. */
export function learnedOf(facts: readonly MemoryRow[], gone: readonly ForgottenRow[]): Learned[] {
  return [
    ...facts.map((fact) => ({ key: fact.id, at: Date.parse(fact.created), how: howOf(fact), fact })),
    ...gone.map((fact) => ({ key: fact.id, at: Date.parse(fact.deleted), how: "gone" as const, fact })),
  ].sort((a, b) => b.at - a.at);
}

/** Every day on which there is something, by its key; today is always there. A thing is on the day of the calendar, or,
 *  with `of`, on the one whose page tells of it: so it is wherever a page stands beside what it tells. */
export function daysOf(told: Told, now: number, of: (at: number) => string = dayKey): Map<string, Day> {
  const today = dayKey(now);
  const days = new Map<string, Day>();
  const on = (key: string): Day => {
    let day = days.get(key);
    if (!day) days.set(key, (day = emptyDay(key)));
    return day;
  };
  const place = (at: number): Day["later"] => {
    const key = of(at);
    return key > today ? on(today).later : on(key);
  };
  on(today);
  for (const page of told.pages) on(page.day).page = page;
  // what she kept of the person is told once, among what she learned, where it can be put right
  const known = new Set([...told.facts, ...told.gone].map((f) => f.id));
  for (const item of told.did) if (!(item.kind === "memory" && known.has(item.undo?.mem_id ?? item.id))) place(Date.parse(item.at)).did.push(item);
  for (const one of learnedOf(told.facts, told.gone)) place(one.at).learned.push(one);
  return days;
}

/** The leaves of the journal, the oldest first: each day she wrote on, and today. */
export function leavesOf(days: ReadonlyMap<string, Day>, today: string): string[] {
  return [...days.values()]
    .filter((d) => d.page || d.key === today)
    .map((d) => d.key)
    .sort();
}

/** A night's work that is not done yet says "unknown" too: nothing is wrong with it. */
export const isGoing = ({ kind, outcome }: AloneItem): boolean => kind === "run" && outcome === "unknown";
/** Whether the person should look at it: it waits for them, it did not work, or nobody knows whether it went. */
export const needsEye = (item: AloneItem): boolean => !isGoing(item) && (item.outcome === "waiting" || item.outcome === "failed" || item.outcome === "unknown");

/** What came of the things she did, in numbers. */
export function outcomesOf(did: readonly AloneItem[]): Record<AloneItem["outcome"], number> {
  const out = { ok: 0, nothing: 0, waiting: 0, failed: 0, unknown: 0 };
  for (const item of did) out[isGoing(item) ? "ok" : item.outcome]++;
  return out;
}

/** What tells most of what she did: what waits for the person, what may have happened, what came to something, a night's
 *  work before a look; then what did not work, and what found nothing. */
const FIRST: Record<AloneItem["outcome"], number> = { waiting: 0, unknown: 1, ok: 2, failed: 3, nothing: 4 };
export function matters(did: readonly AloneItem[]): AloneItem[] {
  const rank = (i: AloneItem) => 2 * FIRST[isGoing(i) ? "ok" : i.outcome] + (i.kind === "schedule" ? 1 : 0);
  return [...did].sort((a, b) => rank(a) - rank(b) || Date.parse(b.at) - Date.parse(a.at));
}

/** All but the looks that found nothing. */
export const came = (did: readonly AloneItem[]): AloneItem[] => did.filter((i) => i.outcome !== "nothing");

/** From which day on everything she did is here: what is before it was not read yet. "" when all of it is.
 *  `of` as in `daysOf`. */
export function wholeFrom(did: Paged<AloneItem> | null, today: string, of: (at: number) => string = dayKey): string {
  if (!did) return dayAfter(today, 1);
  const last = did.rows[did.rows.length - 1];
  return did.more && last ? dayAfter(of(Date.parse(last.at)), 1) : "";
}

/** The paragraphs of a page. */
export const paragraphsOf = (page: string): string[] =>
  page
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

/** How a page begins: its first sentence, which stands where the whole page has no room. */
export function beginningOf(page: string): string {
  const first = paragraphsOf(page)[0] ?? "";
  return /^.+?[.!?…؟](?=\s|$)/u.exec(first)?.[0] ?? first;
}

/** The facts that hold every word of a search; all of them where none is asked. */
export function found(facts: readonly MemoryRow[], query: string): MemoryRow[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...facts];
  return facts.filter((f) => {
    const text = fold(`${f.line} ${f.was?.line ?? ""}`);
    return words.every((w) => text.includes(w));
  });
}

/** A newer reading of the first page over the ones that were read before it: what is in both is taken from the newer,
 *  and what stands before its oldest stays. `whole`: the newer one is all there is. */
export function joined<T>(newer: readonly T[], older: readonly T[], id: (one: T) => string, at: (one: T) => string, whole: boolean): T[] {
  const oldest = newer[newer.length - 1];
  if (whole || !oldest) return [...newer];
  const has = new Set(newer.map(id));
  return [...newer, ...older.filter((one) => !has.has(id(one)) && at(one) <= at(oldest))];
}

/** The days that stand on the line of days: so many that the open one is among them, and today's end where there is room. */
export function lineOf(open: string, today: string, span: number): { from: string; to: string } {
  const ago = daysBetween(open, today);
  // the open day never stands at the very edge: a little of what came after it is seen
  const to = ago < span - 3 ? today : dayAfter(open, Math.min(ago, Math.floor(span / 4)));
  return { from: dayAfter(to, 1 - span), to };
}

// ---------- the river ----------

/** Something with a place in time, laid into rows so that no two stand on each other. `at` px, `wide` px. */
export interface Laid<T> {
  of: T;
  at: number;
  row: number;
}

/** Each takes the first row that is free at its place, the most telling first (`all` is in that order); row 0 is the
 *  nearest to the line, and each hangs on a thread from it, so no words stand in the way of a thread to a farther row.
 *  What finds none is left out, and is told as a dot. */
export function layRows<T>(all: readonly { of: T; at: number; wide: number }[], rows: number, air = 18): { laid: Laid<T>[]; left: { of: T; at: number }[] } {
  const spans: { at: number; wide: number; row: number }[] = [];
  const laid: Laid<T>[] = [];
  const left: { of: T; at: number }[] = [];
  for (const { of, at, wide } of all) {
    const covers = (from: number, to: number, thread: number) => thread > from - air / 2 && thread < to + air / 2;
    const free = (row: number) =>
      spans.every((s) => {
        if (s.row === row) return at + wide + air <= s.at || at >= s.at + s.wide + air;
        return s.row > row ? !covers(at, at + wide, s.at) : !covers(s.at, s.at + s.wide, at);
      });
    let row = 0;
    while (row < rows && !free(row)) row++;
    if (row === rows) left.push({ of, at });
    else {
      spans.push({ at, wide, row });
      laid.push({ of, at, row });
    }
  }
  return { laid, left };
}

/** A soft line over the days: each as high as what she did on it, 0 to 1 of the busiest. */
export function crestOf(high: readonly number[], x: (day: number) => number, y: (high: number) => number): string {
  if (!high.length) return "";
  const p = high.map((h, i) => [x(i), y(h)] as const);
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(p[0]![0])} ${f(p[0]![1])}`;
  for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1]!;
    const [x1, y1] = p[i]!;
    const mid = (x0 + x1) / 2;
    d += `C${f(mid)} ${f(y0)} ${f(mid)} ${f(y1)} ${f(x1)} ${f(y1)}`;
  }
  return d;
}

/** The last day something came of what she did; null while there is none. */
export function lastCame(days: ReadonlyMap<string, Day>): Day | null {
  let last: Day | null = null;
  for (const d of days.values()) if (came(d.did).length && (!last || d.key > last.key)) last = d;
  return last;
}
