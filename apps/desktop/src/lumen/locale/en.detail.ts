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
  // a line's door to the layer under it
  "detail.open": "Open “{line}”",
  "detail.door.choose": "Options",
  "detail.door.plan": "Plan",
  "detail.door.letter": "Letter",
  // the layer: its states
  "detail.reading": "Reading what was composed…",
  "detail.composing": "Athena is composing this…",
  "detail.finding": "Looking for suppliers near you…",
  "detail.empty": "Nothing to show here yet.",
  "detail.problem": "This could not be composed.",
  "detail.retry": "Try again",
  "detail.assumed": "Figures without a site beside them are Athena's estimates.",
  "detail.assumed.plan": "Times you did not give are Athena's proposals.",
  // its options
  "detail.options": { one: "{n} option", other: "{n} options" },
  "detail.approach.usual": "The usual",
  "detail.approach.economic": "Economic",
  "detail.approach.special": "Stands out",
  "detail.from.site": "From {host}",
  "detail.picture.site": "Photo: {host}",
  "detail.picture.generated": "Generated",
  "detail.cost.site": "As its page states it",
  "detail.cost.none": "No price given",
  "detail.choose": "Choose",
  "detail.chosen": "Chosen",
  "detail.choose.problem": "This could not be chosen.",
  // the plan to the day
  "detail.plan.tick": "Tick the line once you are happy with the plan.",
  // the letter, a draft only
  "detail.letter.label": "Draft letter",
  "detail.letter.to": "To",
  "detail.letter.subject": "Subject",
  "detail.letter.draft": "A draft: Athena sends nothing. Copy it into your own mail and fill in the [brackets].",
  "detail.letter.copy": "Copy the letter",
  "detail.letter.copied": "Copied",
  "detail.letter.uncopied": "It could not be copied here; select the text instead.",
} satisfies Record<string, Entry>;
