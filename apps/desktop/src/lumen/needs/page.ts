// What a need's page shows, read from the stored conversation and the turn on screen: her newest answer,
// the parts last drawn (with their outline when they were drawn in threads), the asks beside that answer
// and the newest offer. Pure.

import type { OfferPart, OutlineMode, OutlineSlot, ShapeAsk, ShownBlocks, Turn, TurnPart } from "../../lib/contract";

export interface Page {
  /** Her newest reply's words; "" before one. */
  answer: string;
  /** Why her newest turn stopped; "" when it did not. */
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
  /** The asks beside the newest reply. */
  asks: ShapeAsk[];
  offer: OfferPart | null;
  /** The person's last words, for asking again. */
  asked: string;
}

const partsOf = <K extends TurnPart["kind"]>(turn: Turn | undefined, kind: K) =>
  (turn?.parts ?? []).filter((p): p is Extract<TurnPart, { kind: K }> => p.kind === kind);

export function pageOf(turns: Turn[]): Page {
  const replies = turns.filter((x) => x.role === "athena");
  const last = replies[replies.length - 1];
  const newestFirst = [...replies].reverse();
  // A reply drawn in threads stands with its outline, filled or not; an empty outline draws no parts.
  const drew = newestFirst.find((x) => partsOf(x, "outline").length > 0 || partsOf(x, "blocks").length > 0);
  const outline = partsOf(drew, "outline")[0];
  const offered = newestFirst.find((x) => partsOf(x, "offer").length > 0);
  const person = turns.filter((x) => x.role === "person");
  return {
    answer: last && !last.stopped ? last.text : "",
    stopped: last?.stopped ?? "",
    blocks: partsOf(drew, "blocks").map((p) => p.shown),
    outline: outline?.slots ?? [],
    failed: outline?.failed ?? [],
    mode: outline?.mode ?? "answer",
    draft: replies.some((x) => partsOf(x, "outline").some((p) => p.mode === "questions")),
    asks: partsOf(last, "shape")[0]?.asks ?? [],
    offer: partsOf(offered, "offer")[0] ?? null,
    asked: person[person.length - 1]?.text ?? "",
  };
}
