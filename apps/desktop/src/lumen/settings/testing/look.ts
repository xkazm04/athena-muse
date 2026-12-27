// What the daemon answers when the look is written: the look it had, with what was sent (src/athena/settings.py).

import type { Look, LookBody } from "../../../lib/contract";

export function lookAfter(look: Look, { accent, ...body }: LookBody): Look {
  const next: Look = { ...look, ...body, ...(typeof accent === "number" ? { accent } : {}) };
  // the palette's own colour is no colour of theirs: it is left out
  if (accent === "own") delete next.accent;
  return next;
}
