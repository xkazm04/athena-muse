// A need's page drawn in threads (ADR NEXT-e, docs/features/needs.md): the outline names each part before
// it is built, so its place is kept from the first second; a slot is filled in place when its part
// arrives (a block whose id is the slot's), and says why when it could not be. Pure.

import type { Block, BlockValue, OutlineSlot, PartGlyph, Phrase, ShownBlocks } from "../../lib/contract";
import type { SlotNow } from "../shell/turn";

/** One place on the page: its slot, and the part that fills it once it came. */
export interface Place {
  slot: OutlineSlot;
  block?: Block;
  value?: BlockValue;
  /** filled: its part is in; building: its call runs; waiting: its turn to be built has not come;
   *  later: it is drawn once the person has answered the questions that set the page's scope
   *  (COMPOSITION.md 1); failed: it could not be built (`reason`), or the reply ended before it was. */
  state: "filled" | "building" | "waiting" | "later" | "failed";
  reason?: string;
  reason_code?: Phrase;
}

/** The drawing an outline shows while its part is built, by its kind and how it will be drawn. */
export function glyphOf(slot: OutlineSlot): PartGlyph {
  if (slot.variant === "steps") return "steps";
  if (slot.variant === "route") return "flow";
  if (slot.kind === "checklist") return "check";
  if (slot.kind === "timeline") return "timeline";
  return "list";
}

/** Each slot in the outline's order with what fills it now. `live`: the turn still runs, so a slot not
 *  building yet waits; once it ended, a slot neither filled nor failed was not built. `later`: the page
 *  waits for the person's answers (questions first), so no slot is built yet and none failed. */
export function placesOf(slots: readonly OutlineSlot[], blocks: readonly ShownBlocks[], states: Readonly<Record<string, SlotNow>>, failed: readonly string[], live: boolean, later = false): Place[] {
  const parts = new Map<string, { block: Block; value?: BlockValue }>();
  for (const shown of blocks) for (const block of shown.blocks) parts.set(block.id, { block, value: shown.values[block.id] });
  return slots.map((slot): Place => {
    const part = parts.get(slot.id);
    if (part) return { slot, ...part, state: "filled" };
    const now = states[slot.id];
    if (now?.state === "failed" || failed.includes(slot.id)) return { slot, state: "failed", reason: now?.reason, reason_code: now?.reason_code };
    if (later) return { slot, state: "later" };
    if (!live) return { slot, state: "failed" };
    return { slot, state: now?.state === "building" ? "building" : "waiting" };
  });
}

/** The parts on the page that no slot names (a reply drawn in one run, or a part past its outline). */
export function unplaced(slots: readonly OutlineSlot[], blocks: readonly ShownBlocks[]): ShownBlocks[] {
  const named = new Set(slots.map((s) => s.id));
  return blocks.map((shown) => ({ ...shown, blocks: shown.blocks.filter((b) => !named.has(b.id)) })).filter((shown) => shown.blocks.length > 0);
}
