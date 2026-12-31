// What Monitoring reads beside the ways (those are the bar's own store, around/store.ts) and what runs now (Home's,
// home/store.ts). The first view needs the settings and what the calls came to; the plans of this computer, the accounts,
// the monthly cap and the routines are asked for when a whole view is opened. Each part is asked for by itself, so one
// that fails leaves the others, and the page says which. The readings of a limit and the months in their parts are asked
// for when they are looked at.

import { create } from "zustand";
import * as api from "../../../lib/api";
import type { GlobalSpend, LedgerBy, LedgerCalled, LedgerPage, LedgerPart, Routine, UsageAccount, UsageReading, UsageSetting, UsageView } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { alike } from "../../../lib/kept";
import { createMirror, type Mirror } from "../../../lib/mirror";
import { useMain } from "../../../main/store";
import { followWays } from "../../around/store";
import { readBehind } from "../../motion/turns";
import { DAY } from "./model";

/** As many of the newest calls, and as many months, as the daemon gives at once. */
export const ROWS = 500;
export const MONTHS = 24;
/** A limit's readings are kept this long unless the person says otherwise (`history_days`). */
export const HISTORY_DAYS = 90;
const MINUTE_MS = 60_000;
/** From a door being pressed to its view being there, at the most. */
const SOON_MS = 3000;

export interface Parts {
  usage: UsageView | null;
  settings: UsageSetting[] | null;
  accounts: UsageAccount[] | null;
  spend: GlobalSpend | null;
  ledger: LedgerPage | null;
  routines: Routine[] | null;
}
export type PartKey = keyof Parts;

interface Watch extends Parts {
  /** What could not be read the last time. */
  failed: PartKey[];
  /** By `source|window`; null while it is asked for. */
  readings: Record<string, UsageReading[] | null>;
  /** When calls were, by how many hours back that was asked; what is not here is not known. */
  called: Record<number, LedgerCalled[]>;
  calledFailed: boolean;
  /** Every month in its projects and in its kinds of work; null while they are asked for. */
  parted: Record<LedgerBy, LedgerPart[]> | null;
  partedFailed: boolean;
}

const NONE: Watch = { usage: null, settings: null, accounts: null, spend: null, ledger: null, routines: null, failed: [], readings: {}, called: {}, calledFailed: false, parted: null, partedFailed: false };
export const useWatch = create<Watch>()(() => ({ ...NONE }));

const READS: { [K in PartKey]: () => Promise<NonNullable<Parts[K]>> } = {
  usage: () => api.usage(),
  settings: () => api.usageSettings(),
  accounts: () => api.usageAccounts(),
  spend: () => api.globalSpend(),
  ledger: () => api.ledger(ROWS, undefined, MONTHS),
  routines: () => api.everyRoutine(),
};

async function readThese(keys: readonly PartKey[]): Promise<Partial<Watch>> {
  const answers = await Promise.allSettled(keys.map((k) => READS[k]()));
  const got: Record<string, unknown> = {};
  const failed: PartKey[] = [];
  answers.forEach((a, i) => (a.status === "fulfilled" ? (got[keys[i]!] = a.value) : failed.push(keys[i]!)));
  return { ...(got as Partial<Parts>), failed };
}

const mirrorOf = (keys: readonly PartKey[]): Mirror =>
  createMirror<Partial<Watch>>({
    read: () => readThese(keys),
    apply: ({ failed = [], ...got }) => {
      useWatch.setState((s) => alike(s, { ...s, ...got, failed: [...s.failed.filter((k) => !keys.includes(k)), ...failed] }));
      if (got.ledger && shownBack) void loadCalled(shownBack);
    },
    onFail: () => undefined, // each part says for itself that it failed
    now: () => Date.now(),
    rereadMinMs: 5000,
    follow: () => (moved) => useMain.subscribe((s, was) => s.waysRev !== was.waysRev && moved()),
  });

/** What the first view shows, and what only a whole view does. */
export const FIRST: readonly PartKey[] = ["settings", "ledger"];
const first = mirrorOf(FIRST);
const whole = mirrorOf(["usage", "accounts", "spend", "routines"]);

/** Holds one of them, and reads it again every minute while somebody could see it. */
export function follow(mirror: Mirror): () => void {
  const stop = mirror.hold();
  const tick = setInterval(() => !document.hidden && mirror.nudge(), MINUTE_MS);
  return () => {
    stop();
    clearInterval(tick);
  };
}

/** What the page shows, until it is let go. The ways are read by the bar's own store. */
export function followWatch(): () => void {
  const ways = followWays();
  // what was read before is shown, and read anew once the page stands
  let rest: (() => void) | undefined;
  const { settings, ledger } = useWatch.getState();
  const off = readBehind(!!settings && !!ledger, () => (rest = follow(first)));
  return () => {
    off();
    ways();
    rest?.();
  };
}

/** What a whole view shows besides, until it is let go. */
export const followWhole = (): (() => void) => follow(whole);

/** Somebody presses a door to a whole view: it is read ahead, and held until the view that opens holds it. */
export function readWholeSoon(): void {
  setTimeout(whole.hold(), SOON_MS);
}

/** All that is shown now is read again. */
export const readParts = async (): Promise<void> => void (await Promise.all([first.refresh(), ...(whole.holders() ? [whole.refresh()] : [])]));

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
const NOTHING: UsageReading[] = [];
export const readingsOf = (all: Watch["readings"], source: string | null, window: string | undefined): UsageReading[] | null | undefined => (source && window ? all[keyOf(source, window)] : NOTHING);

/** So many hours back the page shows calls now. */
let shownBack = 0;
/** How many calls there were in all when each time back was asked for. */
const calledWith = new Map<number, number>();

/** When every call of the last so many hours was: the rows are only the newest, and may end long before that. Asked for
 *  again only once there were more calls. */
export async function loadCalled(hours: number): Promise<void> {
  const calls = useWatch.getState().ledger?.totals.calls;
  if (calls === undefined || calledWith.get(hours) === calls) return;
  calledWith.set(hours, calls);
  try {
    const { called = [] } = await api.ledger(1, undefined, undefined, undefined, hours);
    if (calledWith.get(hours) === calls) useWatch.setState((s) => ({ called: { ...s.called, [hours]: called }, calledFailed: false }));
  } catch {
    if (calledWith.get(hours) !== calls) return;
    calledWith.delete(hours);
    useWatch.setState({ calledFailed: true });
  }
}

/** The calls of the last so many hours are shown from now on, with those that come. */
export function showCalled(hours: number): void {
  shownBack = hours;
  void loadCalled(hours);
}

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
  first.reset();
  whole.reset();
  askedFor.clear();
  calledWith.clear();
  shownBack = 0;
  useWatch.setState({ ...NONE });
}
