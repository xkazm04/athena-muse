// What Monitoring reads beside the ways (those are the bar's own store, around/store.ts): the settings, the accounts,
// what the calls came to and who runs now. Each part is asked for by itself, so one that fails leaves the others, and
// the page says which. The readings of a limit and the sums of each project are asked for when they are looked at.

import { create } from "zustand";
import * as api from "../../../lib/api";
import type { GlobalSpend, HomeMark, LedgerPage, Routine, UsageAccount, UsageReading, UsageSetting, UsageView } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { createMirror } from "../../../lib/mirror";
import { useMain } from "../../../main/store";
import { followWays } from "../../around/store";
import { DAY } from "./model";

/** As many of the newest calls, and as many months, as the daemon gives at once. */
export const ROWS = 500;
export const MONTHS = 24;
/** A limit's readings are kept this long unless the person says otherwise (`history_days`). */
const HISTORY_DAYS = 90;
/** So many projects are asked at once for what they came to. */
const AT_ONCE = 6;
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
  /** What each project came to, by its id; null: all of them are being asked. */
  places: Record<string, LedgerPage> | null;
  placesFailed: number;
}

const NONE: Watch = { usage: null, settings: null, accounts: null, spend: null, ledger: null, routines: null, going: null, failed: [], asked: false, readings: {}, places: null, placesFailed: 0 };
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

/** The kept readings of one limit. A plan nobody has read here has none. */
export async function loadReadings(source: string, window: string): Promise<void> {
  const key = keyOf(source, window);
  if (!(key in useWatch.getState().readings)) useWatch.setState((s) => ({ readings: { ...s.readings, [key]: null } }));
  try {
    const { readings } = await api.usageHistory(source, window, HISTORY_DAYS);
    useWatch.setState((s) => ({ readings: { ...s.readings, [key]: readings } }));
  } catch (e) {
    if (e instanceof DaemonError && String(e.error) === "unknown_ref") useWatch.setState((s) => ({ readings: { ...s.readings, [key]: [] } }));
    else
      useWatch.setState((s) => {
        const readings = { ...s.readings };
        delete readings[key]; // not known, which is not the same as none
        return { readings };
      });
  }
}
export const readingsOf = (all: Watch["readings"], source: string | null, window: string | undefined): UsageReading[] | null | undefined => (source && window ? all[keyOf(source, window)] : []);

/** What each project came to by month, a few at a time. The daemon has the sum of a project, not of all at once. */
export async function loadPlaces(ids: readonly string[]): Promise<void> {
  const got: Record<string, LedgerPage> = {};
  let failed = 0;
  const left = [...ids];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let id = left.shift(); id !== undefined; id = left.shift()) {
        try {
          got[id] = await api.ledger(1, id, MONTHS);
        } catch {
          failed++;
        }
      }
    }),
  );
  useWatch.setState({ places: got, placesFailed: failed });
}

/** The rows reach back to the moment `at`: all calls since then are among them. */
export function reaches({ rows }: LedgerPage, at: number): boolean {
  const oldest = rows[rows.length - 1];
  return rows.length < ROWS || (oldest !== undefined && Date.parse(oldest.ts) <= at + DAY / 24);
}

/** For tests: as at the start of the window. */
export function resetWatch(): void {
  parts.reset();
  useWatch.setState({ ...NONE });
}
