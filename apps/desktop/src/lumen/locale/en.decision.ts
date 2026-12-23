// English for the decision panel (COMPOSITION.md 2, 3; ADR NEXT-h): a need's questions asked and decided in
// the centre, each its own thread, keeping as the closing question. Keys start with "decision.". The panel
// package owns this file.

import type { Entry } from "./entry";

export const decision = {
  // questions first (COMPOSITION.md 1): a project-like need begins as a draft, its parts drawn after the answers
  "decision.draft": "Draft project",
  "decision.slot.later": "Drawn after your answers",
  "decision.slot.laterLine": "Waits for your answers",

  // the panel
  "decision.title": "Decisions",
  "decision.open": { one: "{n} question open", other: "{n} questions open" },
  "decision.small": "Make the panel small",
  "decision.small.title": "Make it small and see the page (Escape)",
  "decision.questions": "Questions",
  "decision.retry": "Try again",
  "decision.pill": "Open the decisions",
  "decision.pill.open": { one: "{n} question open", other: "{n} questions open" },
  "decision.pill.draft": "Draft project: decisions",
  "decision.pill.title": "Open the decision panel again",

  // one question, its own thread
  "decision.reopen": "Open this question again",
  "decision.answered": "Answered",
  "decision.fold": "Fold",
  "decision.thread": "What was said about it",
  "decision.approach.usual": "Usual practice",
  "decision.approach.economic": "Economic",
  "decision.approach.special": "Special",
  "decision.cost": "{cost}",
  "decision.cost.title": "What it costs, as she estimates it",
  "decision.picture.generated": "Generated",
  "decision.picture.failed": "No picture",
  "decision.picture.loading": "Picture…",
  "decision.say.placeholder": "Say something about this question",
  "decision.say.label": "Say something about: {ask}",
  "decision.say.send": "Send",
  "decision.say.wait": "Thinking…",
  "decision.say.problem": "What you said could not be answered.",

  // keeping is the closing question
  "decision.keep.ask": "Shall I keep this as a project?",
  "decision.keep.static": "Keep as a project",
  "decision.keep.static.note": "It has an end: a plan to finish, kept until it is done.",
  "decision.keep.open": "Keep as open-ended",
  "decision.keep.open.note": "It goes on: something to tend and grow, with no end date.",
  "decision.keep.none": "Not now",
  "decision.keep.none.note": "It stays a need and goes on its own after its days.",
  "decision.keep.suggested": "Her suggestion",
} satisfies Record<string, Entry>;
