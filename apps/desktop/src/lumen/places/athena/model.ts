// What Athena's own page is made of (ADR NEXT-sp): the days, each with the page she wrote and what was done on it, and one
// day gathered by project. Arithmetic over what the daemon answered; it reads nothing itself.

import type { AloneCount, AloneDay, AloneItem, Card, JournalDay, MemoryRow } from "../../../lib/contract";
import type { Exchange } from "../../../spread/model";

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

/** The paragraphs of a page. */
export const paragraphsOf = (page: string): string[] =>
  page
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

/** So much of a page stands where the whole of it has no room; she is asked for a day in 25 words. */
const OPENING = 220;
/** The day in one sentence, which her page begins with; the first sentence alone of a page that begins at length. */
export function openingOf(page: string): string {
  const first = paragraphsOf(page)[0] ?? "";
  return first.length > OPENING ? beginningOf(page) : first;
}
/** How a page begins: its first sentence. */
export function beginningOf(page: string): string {
  const first = paragraphsOf(page)[0] ?? "";
  return /^.+?[.!?…؟](?=\s|$)/u.exec(first)?.[0] ?? first;
}

// ---------- the river: her days ----------

/** A day as the river shows it: her page, the things she did in numbers, and what she learned of the person. */
export interface Day {
  key: string;
  page: JournalDay | null;
  did: number;
  waiting: number;
  failed: number;
  /** Still going on, or nobody knows whether it went. */
  unknown: number;
  /** The projects she did something in, the ones with most first; "" is outside any. */
  spaces: string[];
  learned: MemoryRow[];
}
export const emptyDay = (key: string): Day => ({ key, page: null, did: 0, waiting: 0, failed: 0, unknown: 0, spaces: [], learned: [] });

const countOf = ({ ok = 0, waiting = 0, failed = 0, unknown = 0 }: AloneCount): number => ok + waiting + failed + unknown;

/** Every day on which there is something, by its key; today is always there. A fact is on the day whose page tells of it
 *  (`of`), as what she did is; what came after today's page stands on today until midnight. */
export function daysOf(told: { pages: readonly JournalDay[]; sums: readonly AloneDay[]; facts: readonly MemoryRow[] }, today: string, of: (at: number) => string): Map<string, Day> {
  const days = new Map<string, Day>();
  const on = (raw: string): Day => {
    const key = raw > today ? today : raw;
    let day = days.get(key);
    if (!day) days.set(key, (day = emptyDay(key)));
    return day;
  };
  on(today);
  for (const page of told.pages) on(page.day).page = page;
  for (const { day: key, projects } of told.sums) {
    const day = on(key);
    for (const p of [...projects].sort((a, b) => countOf(b) - countOf(a))) {
      day.did += countOf(p);
      day.waiting += p.waiting ?? 0;
      day.failed += p.failed ?? 0;
      day.unknown += p.unknown ?? 0;
      if (!day.spaces.includes(p.space_id ?? "")) day.spaces.push(p.space_id ?? "");
    }
  }
  for (const fact of told.facts) if (!fact.always) on(of(Date.parse(fact.created))).learned.push(fact);
  return days;
}

/** Whether there is anything to tell of it. */
export const isBare = (day: Day | undefined): boolean => !day || (!day.page && !day.did && !day.learned.length);

/** The day the page opens on: today, or yesterday while today has nothing yet and yesterday has. */
export function opensOn(days: ReadonlyMap<string, Day>, today: string): string {
  const before = dayAfter(today, -1);
  return isBare(days.get(today)) && !isBare(days.get(before)) ? before : today;
}

/** From which day on all of it is here; "" when nothing is before it. `null`: nothing was read yet. */
export function wholeFrom(read: Paged<{ day: string }> | null, today: string): string {
  if (!read) return dayAfter(today, 1);
  return read.more ? (read.rows[read.rows.length - 1]?.day ?? "") : "";
}

/** A newer reading of the first page over the ones that were read before it: what is in both is taken from the newer,
 *  and what stands before its oldest stays. `whole`: the newer one is all there is. */
export function joined<T extends { day: string }>(newer: readonly T[], older: readonly T[], whole: boolean): T[] {
  const oldest = newer[newer.length - 1]?.day;
  return whole || !oldest ? [...newer] : [...newer, ...older.filter((one) => one.day < oldest)];
}

// ---------- one day, gathered by project ----------

export interface Told {
  did: readonly AloneItem[];
  /** Kept on that day, by whoever told them, in every project. */
  facts: readonly MemoryRow[];
  talk: readonly Exchange[];
  cards: readonly Card[];
}
/** What one day held in one project; "" is outside any. */
export interface Group {
  space: string;
  did: AloneItem[];
  facts: MemoryRow[];
  talk: Exchange[];
  cards: Card[];
}

/** One line for each project, what waits for the person first, then where most came of it; a project where nothing did,
 *  but that was looked at, last. What she and the person keep between them stands after the projects. */
export function groupsOf({ did, facts, talk, cards }: Told): Group[] {
  const groups = new Map<string, Group>();
  const of = (space: string | undefined): Group => {
    const key = space ?? "";
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { space: key, did: [], facts: [], talk: [], cards: [] }));
    return group;
  };
  // a fact is told once, where it can be put right
  const known = new Set(facts.map((f) => f.id));
  for (const item of matters(did)) if (!(item.kind === "memory" && known.has(item.undo?.mem_id ?? item.id))) of(item.space_id).did.push(item);
  for (const fact of facts) of(fact.space_id).facts.push(fact);
  for (const x of talk) of((x.person ?? x.reply)?.space_id).talk.push(x);
  for (const card of cards) of(card.space_id).cards.push(card);
  const n = (g: Group) => came(g.did).length + g.facts.length;
  const rank = (g: Group) => (g.did.some((i) => i.outcome === "waiting") ? 0 : g.did.some(needsEye) ? 1 : n(g) ? 2 : g.talk.length || g.cards.length ? 3 : 4) + (g.space ? 0 : 0.5);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || n(b) - n(a) || b.cards.length + b.talk.length - a.cards.length - a.talk.length);
}

/** What a line says of its project, in the order it is said: how many, and what each was, where each has a name (a
 *  schedule's, a goal's) or is one fact alone. */
export const PARTS = ["waiting", "built", "going", "found", "acted", "learned", "kept", "decided", "unknown", "failed", "talked", "looked"] as const;
export type Part = (typeof PARTS)[number];
export function partsOf({ space, did, facts, talk, cards }: Group): { part: Part; n: number; names: string[] }[] {
  const all = new Map<Part, string[]>();
  const add = (part: Part, name = "") => void all.set(part, [...(all.get(part) ?? []), name]);
  for (const i of did) {
    if (isGoing(i)) add("going", i.why);
    else if (i.outcome === "waiting" || i.outcome === "unknown" || i.outcome === "failed") add(i.outcome, i.why);
    else if (i.outcome === "nothing") add("looked");
    else if (i.kind === "run" || i.kind === "schedule") add(i.kind === "run" ? "built" : "found", i.why);
    else add(i.kind === "action" ? "acted" : "kept");
  }
  for (const f of facts) add(space ? "kept" : "learned", facts.length === 1 ? f.line : "");
  for (const _ of cards) add("decided");
  for (const _ of talk) add("talked");
  // looks that found nothing are told only where there is nothing else to tell
  if (all.size > 1) all.delete("looked");
  return PARTS.flatMap((part) => {
    const of = all.get(part);
    return of ? [{ part, n: of.length, names: of.every(Boolean) ? [...new Set(of)] : [] }] : [];
  });
}

// ---------- the river, laid out ----------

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
