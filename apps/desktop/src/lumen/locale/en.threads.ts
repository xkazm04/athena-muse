// English for a need's reply in threads (ADR NEXT-e, docs/features/needs.md): a slot of the page's outline
// while its part is built. Keys start with "threads.".

import type { Entry } from "./entry";

export const threads = {
  "threads.slot.building": "Building",
  "threads.slot.waiting": "Waiting",
  "threads.slot.buildingLine": "Building this {kind} now…",
  "threads.slot.waitingLine": "Waiting its turn to be built",
  "threads.slot.notBuilt": "The reply ended before this part was built.",
  "threads.kind.table": "table",
  "threads.kind.checklist": "checklist",
  "threads.kind.timeline": "timeline",
} satisfies Record<string, Entry>;
