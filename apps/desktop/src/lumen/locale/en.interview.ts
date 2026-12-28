// English for the talk a project begins with
// (docs/features/page-of-her-own.md). Keys start "interview.".

import type { Entry } from "./entry";

export const interview = {
  "interview.title": "A talk about your project",
  "interview.start": "What would you like to get done?",
  "interview.start.grow": "What should change in {name}?",
  "interview.start.invite": "I give piano lessons, and I lose track of who has paid",
  "interview.start.hint": "One or two sentences are enough. I ask about the rest.",
  "interview.start.long": "That is more than I can take in at once. Tell me in up to {n} letters.",
  "interview.reads": "Let me read that closely.",
  "interview.thinks": "One moment.",
  "interview.goesOn": "I go on with this for now: {what}.",
  "interview.before": "So far I have: {line}.",
  "interview.enough": "That is enough",
  // beside the question
  "interview.beside.said": "You said",
  "interview.beside.page": "Your page",
  "interview.beside.first": "What I heard",
  "interview.beside.changed": "New with this answer",
  "interview.beside.shows": "It will show",
  "interview.beside.all": "Everything so far",
  // all of it
  "interview.told.title": "Everything so far",
  "interview.told.answers": "Your answers",
  "interview.told.again": "Change",
  "interview.told.again.of": "Change your answer to: {ask}",
  "interview.told.close": "Back",
  // the paper
  "interview.paper.title": "What you sign",
  "interview.paper.for": "What it is for",
  "interview.paper.told": "What you told me",
  "interview.paper.fact": "{what}: {value}",
  "interview.paper.counts": "How it counts",
  "interview.paper.keeps": "What I keep",
  "interview.paper.reads": "What I may read",
  "interview.paper.always": "What I always hold to",
  "interview.paper.waits": "What always waits for your signature",
  "interview.paper.outside": "Whatever would change something outside this project",
  "interview.paper.readings": "How I read your words",
  "interview.paper.open": "Not sure yet",
  "interview.paper.costs": "What it takes",
  "interview.paper.cost": "Drawing the page takes about {usd} (estimated).",
  "interview.paper.more": { one: "and {n} more", other: "and {n} more" },
  "interview.paper.back": "Back to the paper",
  "interview.paper.sign": "Hold to sign",
  "interview.paper.signs": "One signature for everything on this paper. You can change it later.",
  "interview.paper.writes": "I am writing down how it counts. You can read the rest already.",
  "interview.paper.one": "One more thing would change what you see here.",
  "interview.paper.answer": "Answer it",
  "interview.paper.change": "Change an answer",
} satisfies Record<string, Entry>;
