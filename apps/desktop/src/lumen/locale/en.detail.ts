// English for the layer under a checklist line (COMPOSITION.md 4, 6): its options with pictures and costs,
// a plan to the day, a letter to the guests (a draft only), and a line's cost. Keys start with "detail.".
// The detail package owns this file.

import type { Entry } from "./entry";

export const detail = {
  // a line's cost at its end, and the checklist's total last
  "detail.cost.assumed": "Estimated by Athena",
  "detail.total": "Total",
  "detail.total.label": "Total {sum}",
  "detail.total.assumed": "Total {sum}, estimated",
  "detail.total.title": "The sum of the lines' costs, some of them estimated by Athena",
  "detail.total.apart": { one: "{n} line in another currency, not counted", other: "{n} lines in other currencies, not counted" },
} satisfies Record<string, Entry>;
