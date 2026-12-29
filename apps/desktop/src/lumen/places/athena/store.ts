// What Athena's page reads, each part by itself (ADR NEXT-sp): her journal, what she did in numbers day by day, what she
// knows of the person, what she keeps for their projects and how the two of them work together; and one day whole, for as
// many days as were opened. One that cannot be read is said where it belongs, and the rest stands. It is read again when a
// turn ends, when a memory or the journal changes, and once a minute while the window is seen.

import { create } from "zustand";
import * as api from "../../../lib/api";
import { CORE, type AloneDay, type AloneItem, type Card, type JournalDay, type MemoryPage, type MemoryRow, type ReusePlaybook, type SpaceRule, type TidiedPage, type Turn } from "../../../lib/contract";
import { DaemonError, subscribe } from "../../../lib/daemon";
import { joined as once } from "../../../lib/joined";
import { kept } from "../../../lib/kept";
import { reasonOf, useMain } from "../../../main/store";
import { exchangesOf } from "../../../spread/model";
import { t } from "../../locale/t";
import { dayAfter, dayKey, joined, PAGE_HOURS, type Paged, pageDayOf, type PageHours, spanOf } from "./model";

/** The most rows one list reads (the daemon's MEMORY_LIMIT_MAX). */
export const MEMORY_PAGE = 200;

/** One reading: null until it answered once; `problem` is why the last try did not, "" when it did. */
export interface Part<T> {
  data: T | null;
  problem: string;
}
const none = <T>(): Part<T> => ({ data: null, problem: "" });

export interface AthenaState {
  pages: Part<Paged<JournalDay>>;
  sums: Part<Paged<AloneDay>>;
  /** Core's: what she knows of the person, with what always holds. */
  facts: Part<MemoryPage>;
  /** The newest kept for any project. */
  kept: Part<MemoryRow[]>;
  ways: Part<ReusePlaybook[]>;
  rules: Part<SpaceRule[]>;
  hours: Part<PageHours>;
}
const NONE = (): AthenaState => ({ pages: none(), sums: none(), facts: none(), kept: none(), ways: none(), rules: none(), hours: none() });
export const useAthena = create<AthenaState>()(NONE);

/** One day whole. */
export interface DayRead {
  page: Part<{ page: JournalDay | null }>;
  did: Part<{ items: AloneItem[]; more: boolean }>;
  facts: Part<MemoryRow[]>;
  talk: Part<Turn[]>;
  /** What the person decided on it. */
  cards: Part<Card[]>;
  /** What she keeps of what was said, which can be forgotten. */
  said: Part<MemoryRow[]>;
}
export const NO_DAY: DayRead = { page: none(), did: none(), facts: none(), talk: none(), cards: none(), said: none() };
export const useDays = create<Record<string, DayRead>>()(() => ({}));

/** What she tidied by herself, for each place that was asked about: core's under `CORE`. */
export const useTidied = create<Record<string, Part<TidiedPage>>>()(() => ({}));

/** For the tests: nothing was read yet. */
export const resetAthena = (): void => {
  useTidied.setState({}, true);
  useAthena.setState(NONE());
  useDays.setState({}, true);
};

/** Several things that changed at once are read once. */
const SOON_MS = 250;
const AGAIN_MS = 60_000;

const idOf = (row: object): string => ("id" in row ? String(row.id) : "day" in row ? String(row.day) : JSON.stringify(row));
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** An answer with everything that is as it was still the same object, and the whole of it when all is: what an equal answer
 *  is drawn from is not drawn again. */
export function keep<T>(had: T | null, now: T): T {
  if (Array.isArray(now)) return kept((had ?? []) as object[], now, idOf) as T;
  if (!had || !now || typeof now !== "object") return now;
  const was = had as Record<string, unknown>;
  const next = Object.fromEntries(Object.entries(now).map(([k, v]) => [k, Array.isArray(v) ? kept((was[k] ?? []) as object[], v, idOf) : same(was[k], v) ? was[k] : v]));
  return [...new Set([...Object.keys(was), ...Object.keys(next)])].every((k) => was[k] === next[k]) ? had : (next as T);
}

const asked: Record<string, number> = {};
/** Reads one part; an older answer never lands over a newer one, a failure keeps what stood there, and
 *  one that says the same changes nothing. */
async function answer<T>(name: string, had: () => Part<T>, fetch: () => Promise<T>, put: (part: Part<T>) => void): Promise<void> {
  const mine = (asked[name] = (asked[name] ?? 0) + 1);
  let next: Part<T>;
  try {
    const data = await fetch();
    next = { data: keep(had().data, data), problem: "" };
  } catch (e) {
    next = { ...had(), problem: reasonOf(e, t("athena.problem")) };
  }
  const was = had();
  if (asked[name] === mine && (next.data !== was.data || next.problem !== was.problem)) put(next);
}
const read = <K extends keyof AthenaState>(part: K, fetch: () => Promise<NonNullable<AthenaState[K]["data"]>>) =>
  answer(part, () => useAthena.getState()[part] as Part<NonNullable<AthenaState[K]["data"]>>, fetch, (next) => useAthena.setState({ [part]: next } as Partial<AthenaState>));
const readOf = <K extends keyof DayRead>(day: string, part: K, fetch: () => Promise<NonNullable<DayRead[K]["data"]>>) =>
  answer(`${day}:${part}`, () => (useDays.getState()[day] ?? NO_DAY)[part] as Part<NonNullable<DayRead[K]["data"]>>, fetch, (next) =>
    useDays.setState((s) => ({ [day]: { ...(s[day] ?? NO_DAY), [part]: next } })),
  );

/** So many places are asked at a time, so that a day is not kept waiting by dozens of projects. */
const TIDIED_AT_ONCE = 4;
export async function readTidied(spaces: readonly string[]): Promise<void> {
  for (let i = 0; i < spaces.length; i += TIDIED_AT_ONCE)
    await Promise.all(
      spaces.slice(i, i + TIDIED_AT_ONCE).map((space) =>
        answer(`tidied:${space}`, () => useTidied.getState()[space] ?? none<TidiedPage>(), () => api.tidied(space), (part) => useTidied.setState({ [space]: part })),
      ),
    );
}

/** Read again as far back as they were: a page may be gone since, for as long as something it was written from is let go. */
export const readPages = () =>
  read("pages", async () => {
    const had = useAthena.getState().pages.data?.rows ?? [];
    const oldest = had[had.length - 1]?.day;
    let { days, more } = await api.journal();
    while (more && oldest && days.length && days[days.length - 1]!.day > oldest) {
      const next = await api.journal(days[days.length - 1]!.day);
      [days, more] = [[...days, ...next.days], next.more];
    }
    return { rows: days, more };
  });
const readSums = () =>
  read("sums", async () => {
    const { days, more } = await api.aloneDays();
    const had = useAthena.getState().sums.data;
    const rows = joined(days, had?.rows ?? [], !more);
    return { rows, more: rows.length > days.length ? had!.more : more };
  });
const earlierPages = () =>
  read("pages", async () => {
    const had = useAthena.getState().pages.data ?? { rows: [], more: true };
    const { days, more } = await api.journal(had.rows[had.rows.length - 1]?.day);
    return { rows: [...had.rows, ...days], more };
  });
const earlierSums = () =>
  read("sums", async () => {
    const had = useAthena.getState().sums.data ?? { rows: [], more: true };
    const { days, more } = await api.aloneDays(had.rows[had.rows.length - 1]?.day);
    return { rows: [...had.rows, ...days], more };
  });
const earlierFacts = () =>
  read("facts", async () => {
    const had = useAthena.getState().facts.data;
    const next = await api.memory(CORE, "fact", MEMORY_PAGE, { before: had?.rows[had.rows.length - 1]?.id });
    return { ...next, rows: [...(had?.rows ?? []), ...next.rows] };
  });

/** So many pages at most are read for one asking. */
const PAGES_AT_ONCE = 14;
const going = new Set<() => Promise<void>>();
/** Reads page after page, until all of a stretch of days is here; what is on its way already is not asked for twice. */
async function back(needs: () => boolean, earlier: () => Promise<void>): Promise<void> {
  if (going.has(earlier)) return;
  going.add(earlier);
  for (let i = 0; i < PAGES_AT_ONCE && needs(); i++) await earlier();
  going.delete(earlier);
}
const oldestOf = (part: Part<Paged<{ day: string }>>, day: string) => !!part.data?.more && !part.problem && (part.data.rows[part.data.rows.length - 1]?.day ?? "") > day;
export const readBackTo = (day: string): Promise<unknown> =>
  Promise.all([
    back(() => oldestOf(useAthena.getState().pages, day), earlierPages),
    back(() => oldestOf(useAthena.getState().sums, day), earlierSums),
    back(() => {
      const { data, problem } = useAthena.getState().facts;
      const last = data?.rows[data.rows.length - 1];
      return !!last && !problem && data.rows.length < data.total && dayKey(Date.parse(last.created)) > day;
    }, earlierFacts),
  ]);

/** Which day's page tells of a moment, by the hours the daemon has now. */
export function byPage(hours: PageHours | null = useAthena.getState().hours.data): (at: number) => string {
  return (at) => pageDayOf(at, hours ?? PAGE_HOURS);
}
const readHours = () =>
  read("hours", async () => {
    const all = await api.usageSettings();
    const of = (key: string, or: number) => {
      const row = all.find((s) => s.key === key);
      const value = row?.value ?? row?.default;
      return typeof value === "number" ? value : or;
    };
    const ends = of("partner_quiet_to", PAGE_HOURS.starts);
    return { hour: of("journal_hour", PAGE_HOURS.hour), starts: ends < 12 ? ends : 0 };
  });

/** So many of the newest facts are looked through for one that was kept for a project. */
const NEWEST = 60;
const readFacts = () =>
  Promise.all([
    read("facts", async () => {
      const had = useAthena.getState().facts.data;
      const next = await api.memory(CORE, "fact", MEMORY_PAGE);
      const last = next.rows[next.rows.length - 1]?.created ?? "";
      // what was read before them stays, but for what may have been let go: it is read again when it is gone to
      return had && had.total === next.total && had.rows.length > next.rows.length ? { ...next, rows: [...next.rows, ...had.rows.slice(next.rows.length).filter((r) => r.created <= last)] } : next;
    }),
    read("kept", async () => (await api.memory(CORE, "fact", NEWEST, { everywhere: true })).rows.filter((r) => r.space_id !== CORE)),
  ]).then(() => undefined);
/** How the two of them work together. */
export const readUs = () => Promise.all([read("ways", api.reusePlaybooks), read("rules", async () => (await api.spaceRules(CORE)).rules)]);

export const loadAthena = () => void Promise.all([readPages(), readSums(), readFacts(), readHours(), ...[...open].map(readDay)]);

// ---------- one day ----------

/** The days that are on the page now: they are read again with the rest. */
const open = new Set<string>();

/** Reads a day; asked for by the day and by the page in the same breath, it is read once. */
export function readDay(day: string): Promise<void> {
  const span = spanOf(day, useAthena.getState().hours.data ?? PAGE_HOURS);
  return once(`athena day ${day} ${span.from}`, () => dayWithin(day, span));
}
async function dayWithin(day: string, { from, to }: { from: number; to: number }): Promise<void> {
  const [since, until] = [new Date(from).toISOString(), new Date(to).toISOString()];
  const within = { since, until, everywhere: true };
  await Promise.all([
    readOf(day, "page", async () => {
      const [page] = (await api.journal(dayAfter(day, 1), 1)).days;
      return { page: page?.day === day ? page : null };
    }),
    readOf(day, "did", () => api.alone(undefined, undefined, day)),
    readOf(day, "facts", async () => (await api.memory(CORE, "fact", MEMORY_PAGE, within)).rows),
    readOf(day, "talk", () => talkOf(since, until)),
    readOf(day, "cards", () => api.cards("resolved", { since, until })),
    readOf(day, "said", async () => (await api.memory(CORE, "episode", MEMORY_PAGE, within)).rows),
  ]);
}
/** Everything that was said on a day: a long one comes in parts, the last first. */
async function talkOf(since: string, until: string): Promise<Turn[]> {
  let { turns, earlier } = await api.conversationBetween(since, until);
  for (let i = 0; i < PAGES_AT_ONCE && earlier && turns[0]; i++) {
    // the bound is the second after the first of these, since two may stand in one second
    const next = await api.conversationBetween(since, new Date(Date.parse(turns[0].created) + 1000).toISOString());
    const has = new Set(turns.map((x) => x.id));
    const more = next.turns.filter((x) => !has.has(x.id));
    if (!more.length) break;
    [turns, earlier] = [[...more, ...turns], next.earlier];
  }
  return turns;
}
/** Where a page of the conversation stood, by the number her book gave it: its day, and the turn it began with. */
export async function dayOfPage(space: string, key: string): Promise<{ day: string; turn: string } | null> {
  let { turns, earlier = 0 } = await api.conversationPage(space);
  for (;;) {
    const x = exchangesOf(turns, earlier).find((e) => e.key === key);
    const turn = x?.person ?? x?.reply;
    if (turn) return { day: byPage()(Date.parse(turn.created)), turn: turn.id };
    if (!earlier || !turns[0] || Number(key.slice(1)) > earlier) return null;
    ({ turns, earlier = 0 } = await api.conversationPage(space, turns[0].id));
  }
}
/** The things of a day before the ones there are. */
export const moreOf = (day: string) =>
  readOf(day, "did", async () => {
    const had = useDays.getState()[day]?.did.data ?? { items: [], more: true };
    const next = await api.alone(had.items[had.items.length - 1]?.at, undefined, day);
    const has = new Set(had.items.map((i) => i.id));
    return { items: [...had.items, ...next.items.filter((i) => !has.has(i.id))], more: next.more };
  });
/** Reads a day and keeps it read while it is on the page. */
export function followDay(day: string): () => void {
  open.add(day);
  void readDay(day);
  return () => void open.delete(day);
}

/** She writes the page of a day again, or for the first time. */
export async function writePage(day: string): Promise<void> {
  const page = await api.writeJournal(day);
  put(day, (rows) => [...rows.filter((d) => d.day !== day), page].sort((a, b) => b.day.localeCompare(a.day)), page);
}
export async function dropPage(day: string): Promise<void> {
  try {
    await api.dropJournal(day);
  } catch (e) {
    if (!(e instanceof DaemonError && e.error === "unknown_ref")) throw e; // it was gone already
  }
  put(day, (rows) => rows.filter((d) => d.day !== day), null);
}
function put(day: string, change: (rows: JournalDay[]) => JournalDay[], page: JournalDay | null): void {
  // a reading that is under way does not know of it
  for (const name of ["pages", `${day}:page`]) asked[name] = (asked[name] ?? 0) + 1;
  useAthena.setState(({ pages }) => ({ pages: { problem: "", data: { rows: change(pages.data?.rows ?? []), more: pages.data?.more ?? false } } }));
  useDays.setState((s) => ({ [day]: { ...(s[day] ?? NO_DAY), page: { data: { page }, problem: "" } } }));
}

/** What a change of her memory can change here: a page is hidden while a fact it was written from is let go, and it is
 *  back with it. */
export function readChanged(): Promise<void> {
  // what an event asked for is in this answer too
  if (!soon.all) clearTimeout(soon.timer);
  return Promise.all([readFacts(), readSums(), readPages(), ...[...open].map(readDay)]).then(() => undefined);
}
/** What is about to be read again; `all`: anything may have changed, not only what her memory can change. */
const soon: { timer?: ReturnType<typeof setTimeout>; all: boolean } = { all: false };

/** Reads it all, and again whenever something in it changed, until it is let go. */
export function followAthena(): () => void {
  loadAthena();
  void readTidied(Object.keys(useTidied.getState()));
  const again = (anything: boolean) => {
    soon.all ||= anything;
    clearTimeout(soon.timer);
    soon.timer = setTimeout(() => {
      if (soon.all) loadAthena();
      else void readChanged();
      soon.all = false;
    }, SOON_MS);
  };
  // a page was written or taken away, or is hidden or shown again with what it was written from
  const heard = subscribe((e) => {
    if (e.type === "journal_changed") again(false);
    // she tidies place by place, and only what is shown here is read again
    else if (e.type === "memory_changed" && (e.space_id ?? CORE) in useTidied.getState()) void readTidied([e.space_id ?? CORE]);
  });
  const stop = useMain.subscribe((s, was) => {
    if (s.resynced !== was.resynced) void readTidied(Object.keys(useTidied.getState()));
    if (s.turnDone !== was.turnDone || s.resynced !== was.resynced) again(true);
    else if (s.memoryRev !== was.memoryRev) again(false);
  });
  const today = () => dayKey(Date.now());
  const minute = setInterval(() => !document.hidden && void Promise.all([readPages(), readSums(), ...[...open].filter((d) => d >= today()).map(readDay)]), AGAIN_MS);
  return () => {
    stop();
    heard();
    clearTimeout(soon.timer);
    soon.all = false;
    clearInterval(minute);
  };
}
