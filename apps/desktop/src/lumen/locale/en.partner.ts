// English for the conversation outside any project (docs/features/partner.md): the thread on Home, what an
// exchange was about, what she offers to begin, and who else finds what was kept. Keys start "partner.".

import type { Entry } from "./entry";

export const partner = {
  "partner.title": "You and Athena",
  "partner.thread": "What you two said, the newest last",
  "partner.reading": "Reading what you two said…",
  "partner.problem": "What you two said could not be read.",
  "partner.ask": "Say anything: a thought, your projects, something new",
  "partner.earlier": "Show earlier",
  "partner.you": "You said:",
  "partner.app": "{app} asked:",
  "partner.her": "Athena said:",
  "partner.writing": "Her reply is coming…",
  "partner.unanswered": "There is no reply to this yet.",
  "partner.again": "Ask again",
  "partner.settings": "Open Settings",
  "partner.blocked": "She cannot answer now: {why}",

  // the first time
  "partner.none": "Talk with Athena about anything. She sees your projects, and what is personal stays between you two.",
  "partner.try": "To begin with",
  "partner.try.free": "Let's just talk for a bit",
  "partner.try.projects": "How do my projects stand?",
  "partner.try.new": "I have an idea for something new",

  // what she did
  "partner.did": { one: "{what}, and {n} more step", other: "{what}, and {n} more steps" },
  "partner.card.waiting": "Waits for your signature",
  "partner.card.approved": "Signed",
  "partner.card.declined": "Declined",
  "partner.card.superseded": "Replaced by a newer one",
  "partner.card.gone": "A card she filed, decided since",

  // what it is about
  "partner.about.none": "Between us",
  "partner.about.free": "Just talking",
  "partner.about.projects": "All projects",
  "partner.about.project": "One project",
  "partner.about.new": "Something new",
  "partner.about.change": "What this was about: {what}. Change it",
  "partner.about.running": "What this is about: {what}. You can change it once her reply is there",
  "partner.about.ask": "What was this about?",
  "partner.about.hint": "A project remembers what was about it. The rest stays between you two.",
  "partner.about.problem": "It could not be changed.",

  // what she offers to begin
  "partner.begin.page": "Answer it on a page",
  "partner.begin.project": "Start this project",
  "partner.begin.starting": "Starting…",
  "partner.begin.done": "Started",
  "partner.begin.page.problem": "The page could not be started.",
  "partner.begin.project.problem": "The project could not be started.",
  "partner.begin.page.line": "She can answer this on a page, from Home: {text}",
  "partner.begin.project.line": "She can start a project from this, from Home: {text}",

  // words she says first
  "partner.opening": "To open the day",
  "partner.open": "Open {name}",

  // a project's switch
  "partner.sight": "Athena may read this project when you talk outside it",
  "partner.sight.on": "Talking with her on Home, she can look into it",
  "partner.sight.off": "You closed it: there she knows its name and nothing more",
  "partner.sight.local": "Closed: this project runs on a model on this computer and that conversation does not, so its words would leave the computer",
  "partner.sight.problem": "It could not be changed.",

  // who else finds a memory
  "partner.mem.personal": "Between you two",
  "partner.mem.personal.who": "no project, agent or app finds it",
  "partner.mem.about": "About {name}",
  "partner.mem.about.who": "no other project finds it",
  "partner.mem.f.who": "Who else finds it",
  "partner.mem.personal.whole": "Nobody. No project, agent or app does, and it stays on this computer.",
  "partner.mem.about.whole": "Only {name} does, and only while core's facts reach it.",
  "partner.mem.project": "a project of yours",
} satisfies Record<string, Entry>;
