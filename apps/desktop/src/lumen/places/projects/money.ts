// What the projects cost this month, in the sky and in the talk about one (ADR NEXT-sp). The daemon answers all of
// them in one read. Only calls on the person's own keys are billed and count against a limit; what ran on a plan stands
// apart, as what it would have cost. A project with nothing billed and no limit has no figure here, and never "$0".

import { create } from "zustand";
import * as api from "../../../lib/api";
import { type AppEvent, type ProjectSpend, SPEND_CAP_MAX, type SpendCapsBody } from "../../../lib/contract";
import { reasonOf } from "../../../main/store";
import { dollarsOf, usdOf } from "../../locale/format";
import { t } from "../../locale/t";
import type { Group, Item } from "./model";
import type { Money } from "./sky";

/** From so much of its limit on a project asks to be looked at. */
export const NEAR = 0.8;

export interface SpendingState {
  by: ReadonlyMap<string, ProjectSpend>;
  read: boolean;
  /** The sky shows what everything costs in place of the roads. */
  shown: boolean;
  /** A limit that could not be kept: of which project, and why. */
  problem: { id: string; why: string } | null;
}
const NONE: SpendingState = { by: new Map(), read: false, shown: false, problem: null };
export const useSpending = create<SpendingState>()(() => ({ ...NONE }));
export const resetSpending = (): void => useSpending.setState({ ...NONE });

let asked = 0;
/** All projects' month. One that cannot be read leaves the sky as it is: the money is beside the point of the page. */
export async function loadSpending(): Promise<void> {
  const is = ++asked;
  try {
    const { items } = await api.projectsSpend();
    if (is === asked) useSpending.setState({ by: new Map(items.map((x) => [x.space_id, x])), read: true });
  } catch {
    // the next change reads it again
  }
}
export function onSpendEvent(e: AppEvent): void {
  if (e.type === "spend_changed") void loadSpending();
}

/** Keeps a limit, or takes it away with null. What was there stands again when it is not kept. */
export async function putLimit(id: string, body: SpendCapsBody): Promise<boolean> {
  const was = useSpending.getState().by.get(id);
  if (!was) return false;
  const put = (next: ProjectSpend) => useSpending.setState(({ by }) => ({ by: new Map(by).set(id, next) }));
  const caps = { ...was.caps };
  for (const key of ["month_usd", "turn_usd"] as const) {
    const value = body[key];
    if (value === null) delete caps[key];
    else if (value !== undefined) caps[key] = value;
  }
  put({ ...was, caps });
  useSpending.setState({ problem: null });
  try {
    const is = await api.setSpaceSpend(id, body);
    put({ ...was, spent_usd: is.spent_usd, held_usd: is.held_usd, caps: is.caps });
    return true;
  } catch (e) {
    put(was);
    useSpending.setState({ problem: { id, why: reasonOf(e) } });
    return false;
  }
}

/** The limits one can pull to. Between them one types. */
const LIMITS = [1, 2, 3, 5, 7.5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000] as const;
/** The places of the line for one project: so far that its limit, or what it cost, stands well inside; no limit is its end. */
export function placesOf(spent: number, limit: number | undefined): number[] {
  const last = LIMITS.findIndex((x) => x >= Math.max(10, spent * 2.5, (limit ?? 0) * 2));
  const places: number[] = LIMITS.slice(0, last < 0 ? LIMITS.length : last + 1);
  if (limit !== undefined && !places.includes(limit)) places.push(limit);
  return places.sort((a, b) => a - b);
}
/** How far along the line a sum lies, from 0 to 1: evenly between two places. The end of the line is "no limit". */
export function alongOf(usd: number, places: readonly number[]): number {
  const all = [0, ...places];
  const i = all.findIndex((x) => x >= usd);
  if (i < 0) return places.length / (places.length + 1);
  if (i === 0) return 0;
  return (i - 1 + (usd - all[i - 1]!) / (all[i]! - all[i - 1]!)) / (places.length + 1);
}

/** A typed limit: a sum the daemon keeps, null for an empty field, undefined for what is no sum. */
export function typedLimit(text: string): number | null | undefined {
  const plain = text.trim().replace(",", ".");
  if (!plain) return null;
  const n = Number(plain);
  return Number.isFinite(n) && n > 0 && n <= SPEND_CAP_MAX ? n : undefined;
}

/** A sum of a month: its cents say enough here. */
export const money = (usd: number): string => (usd > 0 && usd < 0.01 ? dollarsOf("<$0.01") : usdOf(usd));

export function moneyOf(x: ProjectSpend | undefined): Money | null {
  const limit = x?.caps.month_usd;
  if (!x || (!x.spent_usd && limit === undefined)) return null;
  const share = limit === undefined ? null : Math.min(1, (x.spent_usd + x.held_usd) / limit);
  return { share, near: share !== null && share >= NEAR };
}

/** What it cost, in one short piece: "$2.79 of $3.00", "$0.25", or nothing. */
export function shortWord(x: ProjectSpend | undefined): string {
  if (!moneyOf(x)) return "";
  const limit = x!.caps.month_usd;
  return limit === undefined ? money(x!.spent_usd) : t("portfolio.money.of", { spent: money(x!.spent_usd), limit: money(limit) });
}
/** And in a sentence. */
export function moneyWord(x: ProjectSpend | undefined): string {
  if (!x) return "";
  const limit = x.caps.month_usd;
  const plan = x.plan_usd ? t("portfolio.money.plan", { cost: money(x.plan_usd) }) : "";
  if (limit !== undefined) return t("portfolio.money.said", { spent: money(x.spent_usd), limit: money(limit) });
  if (x.spent_usd) return t("portfolio.money.free", { spent: money(x.spent_usd) });
  return [t("portfolio.money.none"), plan].filter(Boolean).join(" ");
}

/** What some projects cost together. */
export const billedWord = (usd: number): string => (usd ? t("portfolio.money.sum", { cost: money(usd) }) : t("portfolio.money.sum.none"));

export interface MoneySum {
  billed: number;
  /** The one that is closest to its limit, and how much of it is gone. */
  closest: { item: Item; share: number } | null;
}
export function moneySum(items: readonly Item[], by: SpendingState["by"]): MoneySum {
  let [billed, closest]: [number, MoneySum["closest"]] = [0, null];
  for (const item of items) {
    const x = by.get(item.id);
    billed += x?.spent_usd ?? 0;
    const share = moneyOf(x)?.share ?? null;
    if (share !== null && (!closest || share > closest.share)) closest = { item, share };
  }
  return { billed, closest };
}

/** The projects as the sky shows them while it shows the money: amber is near its limit, and the figure stands where
 *  the brackets of the name are. What waits for the person waits on; it is not said here. */
export function inMoney(groups: readonly Group[], by: SpendingState["by"]): Group[] {
  return groups.map((g) => ({
    ...g,
    items: g.items.map((i): Item => {
      const x = by.get(i.id);
      const life = moneyOf(x)?.near ? "waits" : i.life === "waits" ? "moves" : i.life;
      return { ...i, life, waits: 0, finds: 0, costs: shortWord(x), stand: moneyWord(x) };
    }),
  }));
}
