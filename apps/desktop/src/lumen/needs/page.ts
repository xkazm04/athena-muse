// What a need's page shows, read from the stored conversation and the turn on screen: her newest answer,
// the parts last drawn (with their outline when they were drawn in threads), the questions on the decision
// panel as her newest answer set them and its threads last changed them, what was said in each question's
// thread, and the newest offer. Pure.

import type { OfferPart, OutlineMode, OutlineSlot, ShapeAsk, ShownBlocks, Turn, TurnPart } from "../../lib/contract";
import type { ThreadLine } from "./Decision";
import { LEAD } from "../theme/layout";

/** Her reply in a question's own thread begins with a tool line of this name, labelled with the question
 *  (`needs.turn.THREAD`); it is no answer of the page's. */
export const THREAD = "ask";

export interface Page {
  /** Her newest answer's words; "" before one. */
  answer: string;
  /** Why her newest answer stopped; "" when it did not. */
  stopped: string;
  /** The parts of the newest reply that drew any, in her order. */
  blocks: ShownBlocks[];
  /** That reply's outline when it was drawn in threads (ADR NEXT-e): its slots in their order, and the
   *  ids of those not filled; empty for a reply in one run. */
  outline: OutlineSlot[];
  failed: string[];
  /** How that reply started (COMPOSITION.md 1): questions, its slots drawn after the person's answers. */
  mode: OutlineMode;
  /** The need began with the questions that set its scope: it is a draft project until it is kept. */
  draft: boolean;
  /** The questions on the decision panel. */
  asks: ShapeAsk[];
  /** What was said in each question's thread, by the question's words, oldest first. */
  threads: Record<string, ThreadLine[]>;
  offer: OfferPart | null;
  /** The person's words her newest answer answered, for asking again. */
  asked: string;
}

const partsOf = <K extends TurnPart["kind"]>(turn: Turn | undefined, kind: K) =>
  (turn?.parts ?? []).filter((p): p is Extract<TurnPart, { kind: K }> => p.kind === kind);

/** The question a turn is her reply about, in its thread; null for an answer. */
export function threadOf(turn: Turn): string | null {
  const first = turn.role === "athena" ? turn.parts?.[0] : undefined;
  return first?.kind === "tool" && first.name === THREAD ? first.label : null;
}

export function pageOf(turns: Turn[]): Page {
  const answers = turns.filter((x) => x.role === "athena" && threadOf(x) === null);
  const last = answers[answers.length - 1];
  const newestFirst = [...answers].reverse();
  // A reply drawn in threads stands with its outline, filled or not; an empty outline draws no parts.
  const drew = newestFirst.find((x) => partsOf(x, "outline").length > 0 || partsOf(x, "blocks").length > 0);
  const outline = partsOf(drew, "outline")[0];
  const offered = newestFirst.find((x) => partsOf(x, "offer").length > 0);
  // The questions: her newest answer's, as a question's thread last changed them.
  let asks: ShapeAsk[] = [];
  for (const turn of [...turns].reverse()) {
    if (turn.role !== "athena") continue;
    const shape = partsOf(turn, "shape").at(-1); // a reply in threads may send them again: the last stands
    if (shape) {
      asks = shape.asks;
      break;
    }
    if (threadOf(turn) === null) break;
  }
  const threads: Record<string, ThreadLine[]> = {};
  let said = "";
  let asked = "";
  for (const turn of turns) {
    if (turn.role === "person") said = turn.text;
    else if (turn.role === "athena") {
      const about = threadOf(turn);
      if (about !== null) (threads[about] ??= []).push({ said, reply: turn.text });
      else if (said) asked = said;
      said = "";
    }
  }
  return {
    answer: last && !last.stopped ? last.text : "",
    stopped: last?.stopped ?? "",
    blocks: partsOf(drew, "blocks").map((p) => p.shown),
    outline: outline?.slots ?? [],
    failed: outline?.failed ?? [],
    mode: outline?.mode ?? "answer",
    draft: answers.some((x) => partsOf(x, "outline").some((p) => p.mode === "questions")),
    asks,
    threads,
    offer: partsOf(offered, "offer").at(-1) ?? null,
    asked: said || asked,
  };
}


/** The first whole sentences of words' first paragraph, up to `most` letters (one at least); null when
 *  that is all of them. */
export function leadOf(text: string, most = LEAD): string | null {
  const first = text.trim().split(/\n\s*\n/)[0] ?? "";
  const sentences = first.split(/(?<=[.!?؟…])\s+/);
  let out = sentences[0] ?? "";
  for (const s of sentences.slice(1)) {
    if (out.length + 1 + s.length > most) break;
    out += " " + s;
  }
  return out.trim().length < text.trim().length ? out : null;
}

/** A short answer as it is set large: one sentence drops its full stop, as a display figure does (UI
 *  night, critic: "391." on the page); a question, an exclamation or two sentences stand as written. */
export function displayed(text: string): string {
  const t = text.trim();
  return /^[^\n]*[^.\s]\.$/.test(t) && !/[.!?]\s/.test(t) ? t.slice(0, -1) : text;
}
