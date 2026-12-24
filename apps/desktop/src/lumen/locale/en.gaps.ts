// English for what the threads and character walks showed and the gaps package fixed (docs/features/needs.md,
// docs/features/lumen.md): a ledger's lines after her total, the lines a part steps aside, a date range.
// Keys start with "gaps.".

import type { Entry } from "./entry";

export const gaps = {
  "gaps.ledger.after.title": "Worked from the total above, so not summed",
  // lines that do not fit step aside whole; this opens the panel where every one reads
  "gaps.whole.more": { one: "{n} more", other: "{n} more" },
  "gaps.whole.all.title": "Show every line; the part scrolls",
  "gaps.whole.more.title": "Open the panel to read every line",
} satisfies Record<string, Entry>;
