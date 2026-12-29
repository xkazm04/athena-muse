// What Monitoring reads beside the ways (those are the bar's own store, around/store.ts): the settings, the accounts,
// what the calls came to and who runs now. Each part is asked for by itself, so one that fails leaves the others, and
// the page says which. The readings of a limit and the months in their parts are asked for when they are looked at.

import { create } from "zustand";
import * as api from "../../../lib/api";
import type { GlobalSpend, HomeMark, LedgerBy, LedgerPage, LedgerPart, Routine, UsageAccount, UsageReading, UsageSetting, UsageView } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { createMirror } from "../../../lib/mirror";
import { useMain } from "../../../main/store";
import { followWays } from "../../around/store";
import { DAY } from "./model";

/** As many of the newest calls, and as many months, as the daemon gives at once. */
export const ROWS = 500;
export const MONTHS = 24;
/** A limit's readings are kept this long unless the person says otherwise (`history_days`). */
export const HISTORY_DAYS = 90;
const MINUTE_MS = 60_000;

export interface Parts {
  usage: UsageView | null;
  settings: UsageSetting[] | null;
  accounts: UsageAccount[] | null;
  spend: GlobalSpend | null;
  ledger: LedgerPage | null;
  routines: Routine[] | null;
  going: HomeMark[] | null;
}
export type PartKey = keyof Parts;

interface Watch extends Parts {
  /** What could not be read the last time. */
  failed: PartKey[];
  /** All of it was asked for once. */
  asked: boolean;
  /** By `source|window`; null while it is asked for. */
  readings: Record<string, UsageReading[] | null>;
  /** Every month in its projects and in its kinds of work; null while they are asked for. */
  parted: Record<LedgerBy, LedgerPart[]> | null;
  partedFailed: boolean;
}

const NONE: Watch = { usage: null, settings: null, accounts: null, spend: null, ledger: null, routines: null, going: null, failed: [], asked: false, readings: {}, parted: null, partedFailed: false };
export const useWatch = create<Watch>()(() => ({ ...NONE }));

const READS: { [K in PartKey]: () => Promise<NonNullable<Parts[K]>> } = {
  usage: () => api.usage(),
  settings: () => api.usageSettings(),
  accounts: () => api.usageAccounts(),
  spend: () => api.globalSpend(),
  ledger: () => api.ledger(ROWS, undefined, MONTHS),
  routines: () => api.everyRoutine(),
  going: async () => (await api.home()).going,
};

async function readAll(): Promise<Partial<Watch>> {
  const keys = Object.keys(READS) as PartKey[];
  const answers = await Promise.allSettled(keys.map((k) => READS[k]()));
  const got: Record<string, unknown> = {};
  const failed: PartKey[] = [];
  answers.forEach((a, i) => (a.status === "fulfilled" ? (got[keys[i]!] = a.value) : failed.push(keys[i]!)));
  return { ...(got as Partial<Parts>), failed, asked: true };
}

const parts = createMirror<Partial<Watch>>({
  read: readAll,
  apply: (answer) => useWatch.setState(answer),
  onFail: () => undefined, // each part says for itself that it failed
  now: () => Date.now(),
  rereadMinMs: 5000,
  follow: () => (moved) => useMain.subscribe((s, was) => s.waysRev !== was.waysRev && moved()),
});

/** Everything the page shows, until it is let go. The ways are read by the bar's own store. */
export function followWatch(): () => void {
  const [ways, rest] = [followWays(), parts.hold()];
  const tick = setInterval(() => !document.hidden && parts.nudge(), MINUTE_MS);
  return () => {
    ways();
    rest();
    clearInterval(tick);
  };
}

export const readParts = (): Promise<void> => parts.refresh();

const keyOf = (source: string, window: string) => `${source}|${window}`;

/** How far back the readings of a limit were asked for, and up to which one of them. */
interface Asked {
  days: number;
  read: string | undefined;
}
const askedFor = new Map<string, Asked>();

/** The kept readings of one limit, so many days back. `read`: when it was read last. What was asked for already is not
 *  asked for again until it was read once more, and what reaches further back is never given up for less. A plan nobody
 *  has read here has none. */
export async function loadReadings(source: string, window: string, days: number, read?: string): Promise<void> {
  const key = keyOf(source, window);
  const before = askedFor.get(key);
  if (before && before.days >= days && before.read === read) return;
  const mine: Asked = { days: Math.max(days, before?.days ?? 0), read };
  askedFor.set(key, mine);
  if (!(key in useWatch.getState().readings)) useWatch.setState((s) => ({ readings: { ...s.readings, [key]: null } }));
  try {
    const { readings } = await api.usageHistory(source, window, mine.days);
    if (askedFor.get(key) === mine) useWatch.setState((s) => ({ readings: { ...s.readings, [key]: readings } }));
  } catch (e) {
    if (askedFor.get(key) !== mine) return;
    if (e instanceof DaemonError && String(e.error) === "unknown_ref") return useWatch.setState((s) => ({ readings: { ...s.readings, [key]: [] } }));
    askedFor.delete(key);
    // what was read of it before is still so
    if (!useWatch.getState().readings[key])
      useWatch.setState((s) => {
        const readings = { ...s.readings };
        delete readings[key]; // not known, which is not the same as none
        return { readings };
      });
  }
}
export const readingsOf = (all: Watch["readings"], source: string | null, window: string | undefined): UsageReading[] | null | undefined => (source && window ? all[keyOf(source, window)] : []);

/** Asks what every month came to in each project and for each kind of work. */
export async function loadParted(): Promise<void> {
  const ask = async (by: LedgerBy) => (await api.ledger(1, undefined, MONTHS, by)).by ?? [];
  try {
    const [space, surface] = await Promise.all([ask("space"), ask("surface")]);
    useWatch.setState({ parted: { space, surface }, partedFailed: false });
  } catch {
    useWatch.setState({ partedFailed: true });
  }
}

/** The rows reach back to the moment `at`: all calls since then are among them. */
export function reaches({ rows }: LedgerPage, at: number): boolean {
  const oldest = rows[rows.length - 1];
  return rows.length < ROWS || (oldest !== undefined && Date.parse(oldest.ts) <= at + DAY / 24);
}

/** For tests: as at the start of the window. */
export function resetWatch(): void {
  parts.reset();
  askedFor.clear();
  useWatch.setState({ ...NONE });
}
