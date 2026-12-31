// The book's model (ADR 0024): a conversation read as spreads. Pure: turns and cards in, pages,
// receipts, tallies and the bookmark's target out. Both windows draw from it; nothing here computes a
// figure, it only reads and words the ones the daemon kept.

import type { Card } from "../lib/contract";
import { type Exchange, plainOf } from "../lumen/partner/exchanges";
import type { LivePart } from "../lumen/partner/parts";

/** Whether the next page tried the same words again (the stopped page links to it). */
export const triedAgainNext = (xs: readonly Exchange[], i: number): boolean => xs[i + 1]?.secondTry === true;

// --- what she did ------------------------------------------------------------------------------

/** The kind of step a receipt marks, which sets its dot. */
export type ReceiptSort = "look" | "memory" | "keep" | "card" | "parts" | "write" | "error" | "unknown";

export interface Receipt {
  sort: ReceiptSort;
  /** ms from the turn's start; absent when no figure was kept. */
  at?: number;
  text: string;
  sub?: string;
}

const SORT_OF: Record<string, ReceiptSort> = { record_list: "look", recall: "memory", remember: "memory", forget: "memory", record_put: "keep", page_tell: "keep" };

/** "1 part could not be shown" / "2 parts could not be shown". */
export const droppedWords = (n: number): string => `${n} ${n === 1 ? "part" : "parts"} could not be shown`;

/**
 * One receipt per step she took, in the order she took it. `actionWords` names a card's action
 * (CardView's headings); `writing` says the last text run is still being written.
 */
export function receiptsOf(
  parts: readonly LivePart[],
  actionWords: (cardId: string) => string | undefined,
  opts: { stopped?: string; stoppedAt?: number; writing?: boolean } = {},
): Receipt[] {
  const out: Receipt[] = [];
  const at = (p: { at?: number }): { at?: number } => (p.at === undefined ? {} : { at: p.at });
  parts.forEach((p, n) => {
    switch (p.kind) {
      case "text":
        if (p.text.trim()) out.push({ sort: "write", ...at(p), text: opts.writing && n === parts.length - 1 ? "Writing to you" : "Wrote to you" });
        return;
      case "tool":
        out.push({ sort: SORT_OF[p.name] ?? "look", ...at(p), text: p.label });
        return;
      case "card": {
        const sub = actionWords(p.id);
        out.push({ sort: "card", ...at(p), text: "Filed a card for your signature", ...(sub ? { sub } : {}) });
        return;
      }
      case "blocks": {
        const titles = p.shown.blocks.map((b) => `“${b.title}”`).join(" and ");
        const text = titles ? `Showed parts of the report: ${titles}` : "Tried to show parts of the report";
        out.push({ sort: "parts", ...at(p), text, ...(p.shown.dropped ? { sub: droppedWords(p.shown.dropped) } : {}) });
        return;
      }
      case "unknown":
        out.push({ sort: "unknown", text: "A step this version of the app cannot show" });
        return;
    }
  });
  if (opts.stopped !== undefined) out.push({ sort: "error", ...(opts.stoppedAt === undefined ? {} : { at: opts.stoppedAt }), text: `Stopped: ${opts.stopped}` });
  return out;
}

// --- words for figures (format, never compute) ---------------------------------------------------

/** Muse costs are estimates; every one on screen says so. */
export function formatCost(usd: number): string {
  if (usd > 0 && usd < 0.0001) return "est. under $0.0001";
  return `est. $${usd < 1 ? usd.toFixed(4) : usd.toFixed(2)}`;
}

/** "4 s", "1 min 05 s". */
export function secs(ms: number): string {
  const t = Math.round(ms / 1000);
  if (t < 60) return `${t} s`;
  return `${Math.floor(t / 60)} min ${String(t % 60).padStart(2, "0")} s`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3 Nov", in the person's own time zone. */
export function dateShort(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Under this many plain characters, a one-paragraph answer is set large. */
export const SHORT_MAX = 240;

/** One run of words and nothing else (a tool line aside), short: the page sets it large. */
export function isShort(parts: readonly LivePart[]): boolean {
  const shown = parts.filter((p) => p.kind !== "tool");
  const only = shown[0];
  return shown.length === 1 && only?.kind === "text" && plainOf(only.text).length < SHORT_MAX;
}

// --- the bookmark ------------------------------------------------------------------------------

/** The page keys of the book the bookmark can open. */
export const NOW = "now";
export const WAITING = "waiting";

/** Waiting cards, in the order they were filed. */
export const waitingCards = (cards: Record<string, Card>): Card[] =>
  Object.values(cards)
    .filter((c) => c.state === "waiting")
    .sort((a, b) => a.created.localeCompare(b.created));

/** The waiting cards that sit on no page of this book (another project's, a routine's). */
export function strayWaiting(xs: readonly Exchange[], cards: Record<string, Card>, live: readonly LivePart[] = []): Card[] {
  const onPage = new Set([...xs.flatMap((x) => x.cards), ...live.flatMap((p) => (p.kind === "card" ? [p.id] : []))]);
  return waitingCards(cards).filter((c) => !onPage.has(c.id));
}

/** Where the bookmark opens: the first page holding a waiting card, else the page being written when
 *  it holds one, else the page of cards waiting elsewhere; null when nothing waits. */
export function bookmarkTarget(xs: readonly Exchange[], cards: Record<string, Card>, live: readonly LivePart[] = []): string | null {
  const waiting = new Set(waitingCards(cards).map((c) => c.id));
  if (waiting.size === 0) return null;
  const page = xs.find((x) => x.cards.some((id) => waiting.has(id)));
  if (page) return page.key;
  if (live.some((p) => p.kind === "card" && waiting.has(p.id))) return NOW;
  return WAITING;
}

/** "1 waits for your signature" / "3 wait for your signature". */
export const waitsWords = (n: number): string => `${n} ${n === 1 ? "waits" : "wait"} for your signature`;
