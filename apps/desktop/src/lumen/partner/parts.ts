// A turn's parts as they are drawn, wherever she answers: the one reducer, for a reply that streams in and for one the
// daemon kept.

import type { KeptMemory, ShownBlocks, TurnPart } from "../../lib/contract";
import { said } from "../locale/said";
import { t } from "../locale/t";

/** One piece of the reply, in the order the stream delivered it. `marks` are where each text delta
 *  began in `text`, so the page can fade in only the words that just arrived. `at` is the part's moment
 *  in ms from the turn's start (ADR 0024): the daemon's figure on a settled turn, this window's own
 *  count while the turn streams, absent on parts stored before moments were kept. */
export type LivePart =
  | { kind: "text"; text: string; marks: number[]; at?: number }
  /** `memory`: what her `remember` kept (ADR 0137). */
  | { kind: "tool"; name: string; label: string; memory?: KeptMemory; at?: number }
  | { kind: "card"; id: string; at?: number }
  /** Report parts she showed (ADR 0022), with the figures the daemon computed then. */
  | { kind: "blocks"; shown: ShownBlocks; at?: number }
  /** A stored part this window has no renderer for: shown as a plain row, never dropped. */
  | { kind: "unknown"; what: string };

const moment = (at: number | undefined): { at?: number } => (at === undefined ? {} : { at });

/** A text delta extends the text run it follows; after a tool line or a card it starts a new run. */
export function appendText(parts: LivePart[], delta: string, at?: number): LivePart[] {
  if (!delta) return parts;
  const last = parts[parts.length - 1];
  if (last?.kind === "text") {
    return [...parts.slice(0, -1), { ...last, text: last.text + delta, marks: [...last.marks, last.text.length] }];
  }
  return [...parts, { kind: "text", text: delta, marks: [0], ...moment(at) }];
}

/** Words that stand on their own, never run on from the ones before them. */
const aLine = (parts: LivePart[], text: string, at?: number): LivePart[] => (text ? [...parts, { kind: "text", text, marks: [0], ...moment(at) }] : parts);

/**
 * The one reducer from a turn's parts to what the transcript draws: fed each streamed event live, and
 * fed a settled turn's stored parts after a reload, so a turn looks the same before and after
 * (inline-structured-rows: one dispatcher, or a kind that rendered live vanishes on reload).
 */
export function addPart(parts: LivePart[], p: TurnPart): LivePart[] {
  switch (p.kind) {
    case "text":
      return appendText(parts, p.text, p.at_ms);
    case "tool":
      // A gated action shows as its card, which follows; a line too would say it twice.
      return p.class === "auto" ? [...parts, { kind: "tool", name: p.name, label: p.label, ...(p.memory ? { memory: p.memory } : {}), ...moment(p.at_ms) }] : parts;
    case "card":
      return [...parts, { kind: "card", id: p.card_id, ...moment(p.at_ms) }];
    case "blocks":
      return [...parts, { kind: "blocks", shown: p.shown, ...moment(p.at_ms) }];
    case "recalled":
      return parts; // what her instructions recalled (ADR 0048): kept by the daemon, not drawn yet
    case "shape":
    case "offer":
      return parts; // a need's asks and offer: its own page draws them (lumen/needs)
    // What only the conversation outside any project has (ADR 0119), here as words: the thread on Home
    // draws them with their buttons and links (lumen/partner).
    case "begin":
      return aLine(parts, t(p.what === "page" ? "partner.begin.page.line" : "partner.begin.project.line", { text: p.text }), p.at_ms);
    case "opening":
      return aLine(parts, p.lines.map((l) => `- ${said(l.line, l.line_code)}`).join("\n"), p.at_ms);
    case "nudge":
    case "handed":
      return aLine(parts, said(p.line, p.line_code), p.at_ms);
    default:
      // A part from a newer daemon: a visible row, never nothing (version skew must not edit the record).
      return [...parts, { kind: "unknown", what: String((p as { kind?: unknown }).kind ?? "") }];
  }
}

/** A settled turn's stored parts, read through the live reducer. */
export const settledParts = (parts: readonly TurnPart[]): LivePart[] => parts.reduce(addPart, []);
