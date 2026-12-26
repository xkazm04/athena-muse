// What a card says of itself, read by every window that signs one.

import type { Card } from "./contract";

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** When a waiting card's action may already have happened (a run cut off, a send nobody heard back from):
 *  the time of that try, "" when the card does not say. null when it has not been tried. */
export function triedAt(card: Card): string | null {
  const { interrupted, pending, resend } = card.args as Record<string, unknown>;
  if (!object(interrupted) && !object(pending) && resend !== true) return null;
  const at = (v: unknown) => (object(v) && typeof v.at === "string" ? v.at : "");
  return at(interrupted) || at(pending);
}

/** A run named on a merge's card, with its goal's title. */
export interface NamedRun {
  run: string;
  goal: string;
}

/** The runs under `key` of a merge's card: `builds_on` (the newest first) or `taken_off`. */
export function namedRuns(card: Card, key: "builds_on" | "taken_off"): NamedRun[] {
  const named = (card.args as Record<string, unknown>)[key];
  if (card.action !== "run_merge" || !Array.isArray(named)) return [];
  return named.filter((r): r is NamedRun & Record<string, unknown> => object(r) && typeof r.run === "string" && typeof r.goal === "string");
}

/** The merges among `waiting` that `card`'s own was built on, in the order they are signed. */
function below(card: Card, waiting: readonly Card[]): Card[] {
  return namedRuns(card, "builds_on")
    .reverse()
    .flatMap(({ run }) => waiting.find((c) => c.action === "run_merge" && (c.args as Record<string, unknown>).run === run) ?? []);
}

/** The merges among `waiting` that were built on `card`'s own: a decline of it takes them off its work. */
export const above = (card: Card, waiting: readonly Card[]): Card[] =>
  card.action === "run_merge" ? waiting.filter((c) => namedRuns(c, "builds_on").some(({ run }) => run === (card.args as Record<string, unknown>).run)) : [];

/** The waiting card that is decided before `card`: the first merge its own was built on (ADR 0102). */
export const decidedFirst = (card: Card, waiting: readonly Card[]): Card | undefined => below(card, waiting)[0];

/** Waiting cards as they can be signed: in their own order, but what a merge was built on before it. */
export const inTurn = (waiting: readonly Card[]): Card[] => [...new Set(waiting.flatMap((card) => [...below(card, waiting), card]))];
