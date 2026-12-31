// The reports other people sent (ADR 0221): one read of all of them, which of them the person has opened, and which
// one lies open. What crosses is the layout; its figures are worked out here when it is opened, from this copy's records.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { SentReport, SentReportView } from "../../lib/contract";
import { localKey } from "../../lib/local";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";

/** Where they stand in the app, while the owner decides: letters on Home, by their stars on the page of the projects, or
 *  with the people. */
export type Form = "letters" | "stars" | "people";
const FORMS: readonly Form[] = ["letters", "stars", "people"];

const SEEN = "athena.sent.seen";
const FORM = "athena.sent.form";
function kept<T>(key: string, none: T, is: (x: unknown) => x is T): T {
  try {
    const x: unknown = JSON.parse(window.localStorage.getItem(localKey(key)) ?? "null");
    return is(x) ? x : none;
  } catch {
    return none;
  }
}
function keep(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(localKey(key), JSON.stringify(value));
  } catch {
    // storage blocked: it holds for as long as the window is open
  }
}

/** Of each share the newest version that was opened. */
type Seen = Readonly<Record<string, number>>;
const isSeen = (x: unknown): x is Seen => !!x && typeof x === "object" && Object.values(x).every((v) => typeof v === "number");
const isForm = (x: unknown): x is Form => FORMS.includes(x as Form);

export interface Open {
  share: string;
  version: number;
  /** It was opened from the people: they stand beside it. */
  people?: boolean;
}
export interface SentState {
  items: readonly SentReport[];
  seen: Seen;
  form: Form;
  open: Open | null;
  /** The versions that were read, by `keyOf`. */
  views: Readonly<Record<string, SentReportView | { problem: string }>>;
}
const begin = (): SentState => ({ items: [], seen: kept(SEEN, {}, isSeen), form: kept<Form>(FORM, "letters", isForm), open: null, views: {} });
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

export function chooseForm(form: Form): void {
  keep(FORM, form);
  useSent.setState({ form, open: null });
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
export function openSent(share: string, version: number, people = false): void {
  useSent.setState(({ seen }) => {
    const next = { ...seen, [share]: Math.max(seen[share] ?? 0, version) };
    keep(SEEN, next);
    return { open: { share, version, people }, seen: next };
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
