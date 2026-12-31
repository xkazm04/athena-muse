// The reports other people sent (ADR 0221): one read of all of them, which of them the person has opened, and which
// one lies open. What crosses is the layout; its figures are worked out here when it is opened, from this copy's records.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { SentReport, SentReportView } from "../../lib/contract";
import { localKey } from "../../lib/local";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";

const SEEN = "athena.sent.seen";
/** Of each share the newest version that was opened. */
type Seen = Readonly<Record<string, number>>;
const isSeen = (x: unknown): x is Seen => !!x && typeof x === "object" && Object.values(x).every((v) => typeof v === "number");
function keptSeen(): Seen {
  try {
    const x: unknown = JSON.parse(window.localStorage.getItem(localKey(SEEN)) ?? "null");
    return isSeen(x) ? x : {};
  } catch {
    return {};
  }
}
function keepSeen(seen: Seen): void {
  try {
    window.localStorage.setItem(localKey(SEEN), JSON.stringify(seen));
  } catch {
    // storage blocked: it holds for as long as the window is open
  }
}

export interface Open {
  share: string;
  version: number;
}
export interface SentState {
  items: readonly SentReport[];
  seen: Seen;
  open: Open | null;
  /** The versions that were read, by `keyOf`. */
  views: Readonly<Record<string, SentReportView | { problem: string }>>;
}
const begin = (): SentState => ({ items: [], seen: keptSeen(), open: null, views: {} });
export const useSent = create<SentState>()(begin);
export const resetSent = (): void => useSent.setState(begin());

export const keyOf = (share: string, version: number): string => `${share}/${version}`;

export async function loadSent(): Promise<void> {
  try {
    const { items } = await api.sentReports();
    useSent.setState({ items });
  } catch {
    // they are beside the point of every page: the next time shows them
  }
}
/** They come between two computers at any time, and nothing tells of it: they are read again when the person is back. */
export function followSent(): () => void {
  void loadSent();
  const again = () => void loadSent();
  addEventListener("focus", again);
  return () => removeEventListener("focus", again);
}

export async function readSent(share: string, version: number): Promise<void> {
  const key = keyOf(share, version);
  const put = (is: SentReportView | { problem: string }) => useSent.setState(({ views }) => ({ views: { ...views, [key]: is } }));
  try {
    put(await api.sentReport(share, version));
  } catch (e) {
    put({ problem: reasonOf(e, t("sent.problem")) });
  }
}
export function openSent(share: string, version: number): void {
  useSent.setState(({ seen }) => {
    const next = { ...seen, [share]: Math.max(seen[share] ?? 0, version) };
    keepSeen(next);
    return { open: { share, version }, seen: next };
  });
  void readSent(share, version);
}
export const closeSent = (): void => useSent.setState({ open: null });

/** All versions of the report of one project, the newest first. */
export interface Letter {
  share: string;
  space_id: string;
  project: string;
  from: string;
  versions: readonly SentReport[];
  newest: SentReport;
  /** The newest was not opened yet. */
  fresh: boolean;
}
export function lettersOf(items: readonly SentReport[], seen: Seen): Letter[] {
  const by = new Map<string, SentReport[]>();
  for (const r of items) by.set(r.share_id, [...(by.get(r.share_id) ?? []), r]);
  return [...by.values()]
    .map((all): Letter => {
      const versions = [...all].sort((a, b) => b.version - a.version);
      const newest = versions[0]!;
      return { share: newest.share_id, space_id: newest.space_id, project: newest.project, from: newest.owner_name, versions, newest, fresh: newest.version > (seen[newest.share_id] ?? 0) };
    })
    .sort((a, b) => b.newest.received.localeCompare(a.newest.received));
}
