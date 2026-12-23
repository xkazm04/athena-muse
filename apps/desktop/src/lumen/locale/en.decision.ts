// English for the decision panel (COMPOSITION.md 2, 3; ADR NEXT-h): a need's questions asked and decided in
// the centre, each its own thread, keeping as the closing question. Keys start with "decision.". The panel
// package owns this file.

import type { Entry } from "./entry";

export const decision = {
  // questions first (COMPOSITION.md 1): a project-like need begins as a draft, its parts drawn after the answers
  "decision.draft": "Draft project",
  "decision.slot.later": "Drawn after your answers",
  "decision.slot.laterLine": "Waits for your answers",
} satisfies Record<string, Entry>;
