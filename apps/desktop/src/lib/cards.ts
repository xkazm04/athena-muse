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
