// What she did, over everything (ADR 0220): the receipts the daemon writes as each thing is done, in plain words.
// Nothing new is kept for it. What one hand did over and over in one project on one day is one deed.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { AppEvent, Receipt } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { daysApart } from "./words";

/** So many are read at once. */
const PAGE = 60;

export interface DidState {
  receipts: readonly Receipt[];
  /** Where the older ones begin; undefined: all are here. */
  next: string | undefined;
  load: "idle" | "ready" | "problem";
  problem: string;
  busy: boolean;
  /** The whole list lies open. */
  open: boolean;
}
const NONE: DidState = { receipts: [], next: undefined, load: "idle", problem: "", busy: false, open: false };
export const useDid = create<DidState>()(() => ({ ...NONE }));
export const resetDid = (): void => useDid.setState({ ...NONE });

const together = (a: readonly Receipt[], b: readonly Receipt[]): Receipt[] => [...new Map([...a, ...b].map((r) => [r.id, r])).values()].sort((x, y) => y.at.localeCompare(x.at));

async function read(before?: string): Promise<void> {
  if (useDid.getState().busy) return;
  useDid.setState({ busy: true });
  try {
    const page = await api.receipts({ limit: PAGE, before });
    // read again from the top: what was read further down stays, with the place it goes on from
    useDid.setState((s) => ({ receipts: together(page.receipts, s.receipts), next: before === undefined && s.receipts.length ? s.next : page.next, load: "ready", problem: "" }));
  } catch (e) {
    useDid.setState((s) => ({ load: s.receipts.length ? "ready" : "problem", problem: reasonOf(e, t("home.deeds.problem")) }));
  } finally {
    useDid.setState({ busy: false });
  }
}
export const loadDid = (): Promise<void> => read();
export const olderDid = (): Promise<void> => read(useDid.getState().next);
export function onDidEvent(e: AppEvent): void {
  if (e.type === "receipt_filed") void loadDid();
}

/** Whose hand it was. */
export type Who = "person" | "twin" | "routine" | "athena" | "agent";
export const WHO: readonly Who[] = ["athena", "person", "twin", "routine", "agent"];
export const whoOf = ({ actor }: Pick<Receipt, "actor">): Who => (actor.startsWith("agent:") ? "agent" : (actor as Who));
export const whoWord = (r: Pick<Receipt, "actor">): string => (whoOf(r) === "agent" ? r.actor.slice("agent:".length) : t(`home.deeds.who.${whoOf(r)}`));

const BRACKETS = /\((.*)\)\s*$/su;
const QUOTED = /"(.*)"\s*$/su;
/** What was done, as she would say it. A summary the daemon wrote in its own words stands as it is. */
export function didWord({ action, target, summary }: Pick<Receipt, "action" | "target" | "summary">): string {
  const inside = BRACKETS.exec(summary)?.[1] ?? "";
  switch (action) {
    case "notion.append_to_page":
      return t("home.deeds.wrote");
    case "notion.create_page":
      return inside ? t("home.deeds.made", { what: inside }) : t("home.deeds.made.one");
    case "gmail.send_mail":
      return inside ? t("home.deeds.mailed", { to: target, what: inside }) : t("home.deeds.mailed.one", { to: target });
    case "page_read":
      return t("home.deeds.read", { what: summary.replace(/^Read /, "") });
    case "run_merge": {
      const what = QUOTED.exec(summary)?.[1];
      return what ? t("home.deeds.merged", { what }) : summary;
    }
    default:
      return summary;
  }
}

export interface Deed {
  /** The newest of them. */
  key: string;
  at: number;
  who: Who;
  by: string;
  what: string;
  space_id: string;
  outcome: Receipt["outcome"];
  /** Why it failed. */
  why: string;
  /** So many times that day. */
  n: number;
}

/** The deeds, the newest first: the same thing on the same day is told once, and how often. */
export function deedsOf(receipts: readonly Receipt[]): Deed[] {
  const deeds: Deed[] = [];
  const by = new Map<string, Deed>();
  for (const r of receipts) {
    const [at, what] = [Date.parse(r.at), didWord(r)];
    const same = [r.actor, r.space_id, r.outcome, what, daysApart(at, 0)].join("\n");
    const was = by.get(same);
    if (was) {
      was.n++;
      continue;
    }
    const deed: Deed = { key: r.id, at, who: whoOf(r), by: whoWord(r), what, space_id: r.space_id, outcome: r.outcome, why: r.outcome === "ok" ? "" : (r.reason ?? ""), n: 1 };
    by.set(same, deed);
    deeds.push(deed);
  }
  return deeds;
}

export interface Sieve {
  who: Who | "";
  /** A project, "" for all, NOWHERE for what belongs to none. */
  where: string;
  outcome: Receipt["outcome"] | "";
  oldest: boolean;
}
export const NOWHERE = "none";
export const ALL: Sieve = { who: "", where: "", outcome: "", oldest: false };
export function sifted(deeds: readonly Deed[], s: Sieve): Deed[] {
  const kept = deeds.filter((d) => (!s.who || d.who === s.who) && (!s.where || (d.space_id || NOWHERE) === s.where) && (!s.outcome || d.outcome === s.outcome));
  return s.oldest ? kept.reverse() : kept;
}
