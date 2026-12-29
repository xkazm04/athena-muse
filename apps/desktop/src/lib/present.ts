// Tells the daemon that somebody is at the window: what Athena does by herself at a quiet moment ends with the first key,
// press or scroll (ADR 0180). A word half typed is kept in the window alone, so nothing else would tell.

import { present } from "./api";

/** Told so often at most. She rests for minutes before she begins anything, so the first one after a rest always goes. */
const AGAIN_MS = 60_000;

let told = -Infinity;
/** Somebody is here, in this window or in the closed frame of a project's page, whose keys and scrolls no listener here hears. */
export function somebodyHere(): void {
  const now = performance.now();
  if (now - told < AGAIN_MS) return;
  told = now;
  present().catch(() => (told = -Infinity)); // the service was away: the next touch tells it
}

/** Follows the person in this window. The answer ends it. */
export function watchPresent(): () => void {
  told = -Infinity;
  const here = () => somebodyHere();
  const signs = ["keydown", "pointerdown", "wheel"] as const;
  for (const s of signs) window.addEventListener(s, here, { capture: true, passive: true });
  return () => signs.forEach((s) => window.removeEventListener(s, here, { capture: true }));
}
