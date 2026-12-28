// English for what is typed under a page, and what is taken away from it
// (docs/features/page-of-her-own.md). Keys start "say.".

import type { Entry } from "./entry";

export const say = {
  "say.way": "How Athena changes this page",
  "say.way.do.says": "From now on I change this page at once. Undo takes it back.",
  "say.way.ask.says": "From now on I show you first. Nothing changes until you take it.",
  "say.name": "What Athena says about this page",
  "say.hint": "Tell this page something, change it, or ask…",
  "say.reads": "Athena is reading it.",
  "say.refused": "That did not reach Athena. Your words are still in the box.",
  "say.tries": "The page itself changes in a moment.",
  "say.taken": "It is on the page now.",
  "say.unknown": "not known yet",
  "say.nothing": "nothing",
  "say.offers": "What Athena suggests, one press each",
  "say.sure": "Yes, change it",
  "say.not_sure": "Leave it as it is",
  "say.as_it_was": "It stays as it is.",
  "say.waits": "Not changed yet.",
  "say.draft": "(Athena's draft)",
  "say.part.stand": "What this page keeps",
  "say.part.page": "The page itself",
} satisfies Record<string, Entry>;
