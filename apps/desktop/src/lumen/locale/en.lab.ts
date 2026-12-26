// English for Think lab (docs/features/think-lab.md): the canvas a large design stands on, its cards, its
// pages, and the one line under it that says what is marked. Keys start with "lab.".

import type { Entry } from "./entry";

export const lab = {
  // the canvas, as it is heard
  "lab.canvas": "{name}: {areas}, {points}",
  "lab.areas": { one: "{n} area", other: "{n} areas" },
  "lab.points": { one: "{n} point", other: "{n} points" },
  "lab.ideas": "Ideas",
  "lab.ideas.n": { one: "{n} idea", other: "{n} ideas" },
  "lab.more": { one: "and {n} more", other: "and {n} more" },

  // a beginning
  "lab.empty": "Every answer puts something here.",

  // a point's state, heard after its name
  "lab.is.draft": "draft",
  "lab.is.idea": "idea",
  "lab.is.clash": "clashes with {names}",
  "lab.is.lit": "just changed",
  "lab.is.asked": "this question can change it",
  "lab.is.offered": "this answer would change it",

  // the line under the canvas: what is marked, each in its own mark
  "lab.line.asked": "Underlined: this question can change it",
  "lab.line.asked.short": "Underlined: open now",
  "lab.line.offered": "Underlined: this answer would change it",
  "lab.line.offered.short": "Underlined: would change",
  "lab.line.lit": "Lit: just changed",
  "lab.line.lit.short": "Lit: new",
  "lab.line.clash": { one: "Two points clash", other: "{n} clashes" },
  "lab.line.clash.short": "Clash",
  "lab.line.draft": "Faint: a draft",
  "lab.line.draft.short": "Faint: draft",
  "lab.line.idea": "Hollow dot: an idea",
  "lab.line.idea.short": "Idea",
  // and what belongs to the point pointed at
  "lab.ties.on": "It rests on {names}.",
  "lab.ties.by": { one: "{names} rests on it.", other: "{names} rest on it." },
  "lab.ties.clash": "It clashes with {names}.",
  "lab.ties.changes": "It would change {names}.",
  "lab.ties.adds": "It would add {names}.",
  "lab.ties.others": { one: "{n} other", other: "{n} others" },

  // what she is on
  "lab.doing.first": "Athena is preparing your first question",
  "lab.doing.asks": "Athena is preparing the next question",
  "lab.doing.drafts": "Athena is drafting points",
  "lab.doing.drafts.about": "Athena is drafting {about}",
  "lab.doing.words": "Athena is reading what you said",
  "lab.doing.lookup": "Athena is looking something up",
  "lab.doing.lookup.about": "Athena is looking up {about}",
  "lab.doing.picture": "Athena is drawing a picture",
  "lab.doing.picture.about": "Athena is drawing {about}",
  "lab.drafts": { one: "{n} draft waits for you", other: "{n} drafts wait for you" },

  // a card and a page
  "lab.out": "Back to the whole",
  "lab.out.area": "Back to {area}",
  "lab.none": "Nothing here yet.",
  "lab.draft": "Draft",
  "lab.area.drafts": { one: "{n} draft here", other: "{n} drafts here" },
  "lab.keep": "Keep it",
  "lab.keep.all": "Keep them all",
  "lab.leave": "Leave it out",
  "lab.leave.all": "Leave them out",
  "lab.about": "Say something about it",
  "lab.like": "The usual way: {like}",
  "lab.on": "It rests on",
  "lab.by": "Rests on it",
  "lab.free": "Nothing rests on it, and it rests on nothing.",
  "lab.clash": "Clashes with {name}",
  "lab.sources": "Read on",
  "lab.from.person": "You decided this.",
  "lab.from.athena": "I drafted this.",
  "lab.from.page": "From a page.",
  "lab.prev": "Before it: {name}",
  "lab.next": "Next: {name}",

  // an idea's page
  "lab.idea.open": "This is only an idea. Nothing changes until you take it in.",
  "lab.idea.would": "What it would change",
  "lab.idea.take": "Take it in",
  "lab.idea.refuse": "No, thank you",
  "lab.would.add": "{name} would be new in {area}.",
  "lab.would.area": "{name} would be a new area.",
  "lab.would.change": "{name} would read differently.",
  "lab.would.move": "{name} would move to {area}.",
  "lab.would.out": "{name} would go.",
  "lab.would.clash": "{a} and {b} would clash.",
  "lab.would.link": "{name} would rest on {on}.",

  // one line, heard after each round
  "lab.round.new": "New: {names}.",
  "lab.round.changed": "Changed: {names}.",
  "lab.round.kept": "Kept: {names}.",
  "lab.round.out": "Left out: {names}.",
  "lab.round.clash": "These clash now: {names}.",
  "lab.round.shaken": "Look at these again: {names}.",
  "lab.round.none": "No point changed.",
} satisfies Record<string, Entry>;
