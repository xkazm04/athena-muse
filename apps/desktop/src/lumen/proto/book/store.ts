// What her book reads, each part by itself (ADR NEXT-sp): her journal, what she did on her own, what she knows of the
// person, and how the two of them work together. One that cannot be read is said where it belongs, and the rest stands.
// It is read again when a turn ends, when a memory changes, and once a minute while the window is seen.

import { create } from "zustand";
import * as api from "../../../lib/api";
import { CORE, type AloneItem, type ForgottenRow, type JournalDay, type MemoryPage, type ReusePlaybook, type SpaceRule } from "../../../lib/contract";
import { reasonOf, useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { MEMORY_PAGE } from "../../places/Memory";
import { dayKey, joined, type Paged, wholeFrom } from "./model";

/** One reading: null until it answered once; `problem` is why the last try did not, "" when it did. */
export interface Part<T> {
  data: T | null;
  problem: string;
}

export interface BookState {
  pages: Part<Paged<JournalDay>>;
  did: Part<Paged<AloneItem>>;
  facts: Part<MemoryPage>;
  gone: Part<ForgottenRow[]>;
  ways: Part<ReusePlaybook[]>;
  rules: Part<SpaceRule[]>;
}

const none = <T>(): Part<T> => ({ data: null, problem: "" });
const NONE = (): BookState => ({ pages: none(), did: none(), facts: none(), gone: none(), ways: none(), rules: none() });
export const useBook = create<BookState>()(NONE);
/** For the tests: nothing was read yet. */
export const resetBook = (): void => useBook.setState(NONE());

/** Several things that changed at once are read once. */
const SOON_MS = 250;
const AGAIN_MS = 60_000;

const asked: Partial<Record<keyof BookState, number>> = {};
/** Reads one part; an older answer never lands over a newer one, and a failure keeps what stood there. */
async function read<K extends keyof BookState>(part: K, fetch: () => Promise<NonNullable<BookState[K]["data"]>>): Promise<void> {
  const mine = (asked[part] = (asked[part] ?? 0) + 1);
  let next: Partial<BookState>;
  try {
    next = { [part]: { data: await fetch(), problem: "" } } as Partial<BookState>;
  } catch (e) {
    next = { [part]: { ...useBook.getState()[part], problem: reasonOf(e, t("pp.book.problem")) } } as Partial<BookState>;
  }
  if (asked[part] === mine) useBook.setState(next);
}

export const readPages = () =>
  read("pages", async () => {
    const { days, more } = await api.journal();
    const had = useBook.getState().pages.data;
    const rows = joined(days, had?.rows ?? [], (d) => d.day, (d) => d.day, !more);
    return { rows, more: rows.length > days.length ? had!.more : more };
  });
export const readDid = () =>
  read("did", async () => {
    const { items, more } = await api.alone();
    const had = useBook.getState().did.data;
    const rows = joined(items, had?.rows ?? [], (i) => i.id, (i) => i.at, !more);
    return { rows, more: rows.length > items.length ? had!.more : more };
  });
/** The pages, and the things, before those there are. */
export const earlierPages = () =>
  read("pages", async () => {
    const had = useBook.getState().pages.data ?? { rows: [], more: true };
    const { days, more } = await api.journal(had.rows[had.rows.length - 1]?.day);
    return { rows: [...had.rows, ...days], more };
  });
export const earlierDid = () =>
  read("did", async () => {
    const had = useBook.getState().did.data ?? { rows: [], more: true };
    const { items, more } = await api.alone(had.rows[had.rows.length - 1]?.at);
    const has = new Set(had.rows.map((i) => i.id));
    return { rows: [...had.rows, ...items.filter((i) => !has.has(i.id))], more };
  });
/** A stretch of days is read page by page until all she did in it is here; so many pages at most, for one asking. */
const PAGES_AT_ONCE = 14;
export async function readDidTo(day: string): Promise<void> {
  for (let i = 0; i < PAGES_AT_ONCE; i++) {
    const { data, problem } = useBook.getState().did;
    if (!data || problem || wholeFrom(data, dayKey(Date.now())) <= day) return;
    await earlierDid();
  }
}
/** It was taken back: the older pages are not read again for it. */
export const dropDid = (id: string): void => useBook.setState(({ did }) => ({ did: { ...did, data: did.data && { ...did.data, rows: did.data.rows.filter((i) => i.id !== id) } } }));
export const readMemory = () =>
  Promise.all([read("facts", () => api.memory(CORE, "fact", MEMORY_PAGE)), read("gone", () => api.forgotten(CORE))]).then(() => undefined);
const readWays = () => Promise.all([read("ways", api.reusePlaybooks), read("rules", async () => (await api.spaceRules(CORE)).rules)]);

export const loadBook = () => void Promise.all([readPages(), readDid(), readMemory(), readWays()]);

/** She writes the page of a day again, or for the first time. */
export async function writePage(day: string): Promise<void> {
  const page = await api.writeJournal(day);
  put((rows) => [...rows.filter((d) => d.day !== day), page].sort((a, b) => b.day.localeCompare(a.day)));
}
export async function dropPage(day: string): Promise<void> {
  await api.dropJournal(day);
  put((rows) => rows.filter((d) => d.day !== day));
}
function put(change: (rows: JournalDay[]) => JournalDay[]): void {
  asked.pages = (asked.pages ?? 0) + 1; // a reading that is under way does not know of it
  useBook.setState(({ pages }) => ({ pages: { problem: "", data: { rows: change(pages.data?.rows ?? []), more: pages.data?.more ?? false } } }));
}

/** Reads it all, and again whenever something in it changed, until it is let go. */
export function followBook(): () => void {
  loadBook();
  let soon: ReturnType<typeof setTimeout> | undefined;
  let all = false;
  const again = (whole: boolean) => {
    all ||= whole;
    clearTimeout(soon);
    soon = setTimeout(() => {
      if (all) loadBook();
      else void Promise.all([readMemory(), readDid()]);
      all = false;
    }, SOON_MS);
  };
  const stop = useMain.subscribe((s, was) => {
    if (s.turnDone !== was.turnDone || s.resynced !== was.resynced) again(true);
    else if (s.memoryRev !== was.memoryRev) again(false);
  });
  const minute = setInterval(() => !document.hidden && void Promise.all([readPages(), readDid()]), AGAIN_MS);
  return () => {
    stop();
    clearTimeout(soon);
    clearInterval(minute);
  };
}
