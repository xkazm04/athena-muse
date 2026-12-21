// The window's half of ADR 0050, mirroring `src/athena/regions.py`: refuse a late or out-of-order result
// instead of drawing it over a newer one. Pure; nothing here is wired to a view yet.

import type { TurnEvent } from "./contract";

/** A region's result at `rev` is late when a newer one was drawn; nothing drawn, or the same again, is not. */
export function isLate(drawn: number | undefined, rev: number): boolean {
  return drawn !== undefined && rev < drawn;
}

/**
 * A turn's event is late unless it belongs to the turn being drawn and comes after the last one applied.
 * A `start` begins a turn of its own, so it is never late.
 */
export function isTurnLate(drawing: string | undefined, lastSeq: number, event: TurnEvent): boolean {
  if (event.type === "start") return false;
  return event.turn_id !== drawing || (event.seq ?? 0) <= lastSeq;
}
