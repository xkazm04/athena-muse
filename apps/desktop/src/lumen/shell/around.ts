// What her turn touches in the window it runs in. The main window reads its cards and wears the look she chose
// (main/store.ts says how); her small window has neither, and the turn is the same (ADR 0225).

import type { Character } from "../../lib/contract";

interface Around {
  /** The gate filed a card: what waits is read again. */
  cards: () => void;
  /** She chose the look of the project the turn runs in. */
  wear: (space: string, character: Character) => void;
}

export const around: Around = { cards: () => undefined, wear: () => undefined };

/** The turns whose stream was lost, by id: each reads its kept reply back. */
export const lost = new Map<string, { space: string; read: () => void }>();

/** The daemon says that `turn` ended; without one, any may have: the events of a while were missed. */
export function readLost(turn?: string): void {
  if (turn === undefined) for (const one of [...lost.values()]) one.read();
  else lost.get(turn)?.read();
}
