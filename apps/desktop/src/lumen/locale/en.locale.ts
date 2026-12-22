// English words for choosing the language, and what the locale track says beside it. Keys start with
// "locale." so no two files can claim the same one. A language is named in its own script in every
// locale, as language pickers do.

import type { Entry } from "./entry";

export const locale = {
  "locale.head": "Language",
  "locale.sub": "Kept with your settings. The whole window follows; Arabic reads right to left.",
  "locale.en": "English",
  "locale.en.sub": "The default",
  "locale.ar": "العربية",
  "locale.ar.sub": "Arabic, right to left",
  // Shown under Arabic wherever the language is chosen: the setup's Look menu, and beside Arabic in
  // Settings (the settings track). The Arabic is a draft until a native speaker reviews it (ADR 0089).
  "locale.ar.draft": "The Arabic is a first draft, waiting for a native speaker's review.",
  "locale.voice.english": "The voices speak English for now, so samples play in English.",
  // The window's own words for a daemon that did not answer at all, and for a failure with no words.
  "locale.unreachable": "Athena's background service is not reachable.",
  "locale.problem": "Something went wrong.",
} as const satisfies Record<string, Entry>;
