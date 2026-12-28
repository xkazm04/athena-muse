// English for what is typed under a page, and what is taken away from it
// (docs/features/page-of-her-own.md). Keys start "say.".

import type { Entry } from "./entry";

export const say = {
  "say.way": "How Athena changes this page",
  "say.way.do.says": "From now on I change this page at once. Undo takes it back.",
  "say.way.ask.says": "From now on I show you first. Nothing changes until you take it.",
} satisfies Record<string, Entry>;
