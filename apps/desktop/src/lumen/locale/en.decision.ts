// English for the decision panel (COMPOSITION.md 2, 3; ADR NEXT-m): a need's questions asked and decided in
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

  // answers picked, then sent together (ADR NEXT-n)
  "decision.answer": "Her answer",
  "decision.done": "Answered",
  "decision.step": "Question {n}: {ask}",
  "decision.step.keep": "Keep",
  "decision.pick": "Pick an answer: you send them together",
  "decision.picked": "{n} of {of} picked",
  "decision.send": { one: "Send {n} answer", other: "Send {n} answers" },
  "decision.send.none": "Send answers",
  "decision.words.all": "Read all",
  "decision.words.less": "Show less",
  "decision.say.open": "In my own words",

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
  "decision.keep.static": "Keep it as a project",
  "decision.keep.static.note": "What you know, an overview and schedules that fetch; it waits for you.",
  "decision.keep.open": "Keep it open-ended",
  "decision.keep.open.note": "I work on it between your visits, goal by goal.",
  "decision.keep.none": "Not now",
  "decision.keep.none.note": "It stays a need and goes on its own after its days.",
  "decision.keep.suggested": "Her suggestion",
  // a flat whose worth was asked: keeping it plans the sale (the overview package's words)
  "decision.keep.sell.ask": "Shall I keep this as a project to sell your flat?",
  "decision.keep.sell.why": "I'd keep the listings I read, build the steps to sell with their costs, and watch the prices.",
  "decision.keep.sell.sell": "Yes, plan the sale",
  "decision.keep.sell.sell.note": "Steps to sell, the price dashboard, deadlines",
  "decision.keep.sell.watch": "Keep watching the prices",
  "decision.keep.sell.watch.note": "The dashboard read again now and then",
  "decision.keep.sell.no": "No, the estimate is enough",
} satisfies Record<string, Entry>;
