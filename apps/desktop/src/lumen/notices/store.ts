// Everything the window tells by itself goes through here (ADR 0227): a feature says what it has to tell, and one
// component draws it (Notices.tsx) and one place in the bar keeps what waits (Waits.tsx). No feature has a popup of its
// own. What asks for an answer carries it itself (`Answer`, ADR 0231): what is asked stands there whole, with its yes and
// its no, and each kind of answer keeps its own guard against a press nobody meant.

import { useEffect, useLayoutEffect, type ComponentType, type ReactNode } from "react";
import { create } from "zustand";
import type { Route } from "../../main/route";
import { useMain } from "../../main/store";

/** `asks`: something needs an answer. `trouble`: something does not work. `work`: something is being made. */
export type NoticeKind = "asks" | "trouble" | "news" | "work";
/** `stays`: over the page until it is answered, over or put aside. `soon`: over the page for a while, then in the bar.
 *  `quiet`: in the bar only. */
export type Urgency = "stays" | "soon" | "quiet";
/** Why it went: the person put it away or took one of its ways, its time was over, or what told it took it back. */
export type Gone = "dismissed" | "acted" | "expired" | "withdrawn";

export interface NoticeAct {
  label: () => string;
  /** A refusal is said under the notice, which stays then. */
  run: () => unknown;
  /** After it the notice goes, only leaves the page and waits in the bar, or stands until what told it says otherwise. */
  then?: "gone" | "rests" | "stays";
}

export interface AnswerProps {
  /** Where it stands, and whether it can be seen. Another place is a moment to read again before a yes counts: what lies
   *  under the pointer may be another button by now. */
  at: string;
}

export interface Notice {
  /** The same id again takes the place of the one before. */
  id: string;
  /** What this telling is about: a repeat about something else comes over the page again, the same changes its words. */
  about?: string;
  kind: NoticeKind;
  urgency: Urgency;
  /** Read each time it is drawn, so it follows the language. */
  words: () => string;
  detail?: () => ReactNode;
  acts?: [NoticeAct] | [NoticeAct, NoticeAct];
  /** What is asked, whole, and its answers, in place of the words and the ways on. */
  Answer?: ComponentType<AnswerProps>;
  /** It goes only when what it is about is over: the person can put it aside, not away. */
  keeps?: boolean;
  /** Seen for so long (ms) it goes altogether, and does not wait in the bar. */
  lasts?: number;
  /** Where the person sees it anyway: nothing is told there, and going there ends it. */
  there?: (route: Route) => boolean;
  /** It stood over the page long enough to be read. */
  whenTold?: () => void;
  whenGone?: (why: Gone) => void;
}

export interface Row {
  notice: Notice;
  /** The order in which they came over the page. */
  seq: number;
  /** It waits in the bar and stands over the page no more. */
  rests: boolean;
}

export const useNotices = create<{ rows: readonly Row[] }>()(() => ({ rows: [] }));

/** News nobody looked at goes after so many others. */
const KEPT_MAX = 30;

let seq = 0;
/** What a feature still tells and the person has put away: the same is not told again while it does. */
const away = new Map<string, string>();

const rowOf = (id: string) => useNotices.getState().rows.find((r) => r.notice.id === id);
const put = (rows: readonly Row[]) => useNotices.setState({ rows });
const aboutOf = (n: Notice) => n.about ?? "";

const saysOf = ({ kind, urgency, words, detail, acts, keeps }: Notice) => {
  const under = detail?.();
  return JSON.stringify([kind, urgency, words(), typeof under === "string" ? under : !!under, acts?.map((a) => a.label()), !!keeps]);
};

export function tell(notice: Notice): void {
  if (notice.there?.(useMain.getState().route)) return;
  const { rows } = useNotices.getState();
  const was = rowOf(notice.id);
  if (was && aboutOf(was.notice) === aboutOf(notice)) {
    const alike = saysOf(was.notice) === saysOf(notice);
    // what its ways do may have changed all the same; nothing is drawn for that
    if (alike) was.notice = notice;
    else put(rows.map((r) => (r === was ? { ...r, notice, rests: r.rests || notice.urgency === "quiet" } : r)));
    return;
  }
  const row: Row = { notice, seq: ++seq, rests: notice.urgency === "quiet" };
  const others = rows.filter((r) => r !== was);
  const over = others.length - KEPT_MAX + 1;
  const old = over > 0 ? new Set(others.filter((r) => r.rests && !r.notice.keeps).slice(0, over)) : null;
  put([...(old ? others.filter((r) => !old.has(r)) : others), row]);
}

function end(id: string, why: Gone): void {
  const row = rowOf(id);
  if (!row) return;
  if (why !== "withdrawn") away.set(id, aboutOf(row.notice));
  put(useNotices.getState().rows.filter((r) => r !== row));
  row.notice.whenGone?.(why);
}

/** What told it takes it back. */
export function withdraw(id: string): void {
  end(id, "withdrawn");
  away.delete(id);
}

export const expire = (id: string): void => end(id, "expired");

/** It leaves the page and waits in the bar. */
export function rest(id: string): void {
  if (rowOf(id)?.rests === false) put(useNotices.getState().rows.map((r) => (r.notice.id === id ? { ...r, rests: true } : r)));
}

/** All that stands over the page waits in the bar: the person looks at the list. */
export function restAll(): void {
  if (useNotices.getState().rows.some((r) => !r.rests)) put(useNotices.getState().rows.map((r) => (r.rests ? r : { ...r, rests: true })));
}

/** The person puts it away; one that waits for an answer only leaves the page. */
export function dismiss(id: string): void {
  if (rowOf(id)?.notice.keeps) rest(id);
  else end(id, "dismissed");
}

export function dismissAll(): void {
  for (const { notice } of [...useNotices.getState().rows]) if (!notice.keeps) end(notice.id, "dismissed");
}

/** Takes one of its ways; rejects when that was refused, and the notice stays. */
export async function take(id: string, act: NoticeAct): Promise<void> {
  const about = rowOf(id)?.notice.about;
  await act.run();
  const now = rowOf(id);
  if (!now || now.notice.about !== about) return; // something else is told there by now
  if (act.then === "stays") return;
  if (act.then === "rests" || now.notice.keeps) rest(id);
  else end(id, "acted");
}

/** The person went where something told is seen anyway. */
export function arrive(route: Route): void {
  for (const { notice } of [...useNotices.getState().rows]) if (notice.there?.(route)) end(notice.id, "acted");
}

/** Tells it for as long as it is given and what gives it is drawn. Put away, it is not told again until it is about
 *  something else. */
export function useNotice(notice: Notice | null | undefined): void {
  const id = notice?.id;
  useEffect(() => (id === undefined ? undefined : () => withdraw(id)), [id]);
  useLayoutEffect(() => {
    if (!notice) return;
    if (away.get(notice.id) === aboutOf(notice)) return;
    away.delete(notice.id);
    tell(notice);
  });
}

const RANK: Record<NoticeKind, number> = { trouble: 0, asks: 1, work: 2, news: 2 };
/** What stays before what passes, and of those the newest first. */
export const inOrder = (rows: readonly Row[]): Row[] =>
  [...rows].sort((a, b) => Number(a.notice.urgency !== "stays") - Number(b.notice.urgency !== "stays") || RANK[a.notice.kind] - RANK[b.notice.kind] || b.seq - a.seq);

export function resetNotices(): void {
  away.clear();
  put([]);
}
