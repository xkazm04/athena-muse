// English for asking other models (docs/features/consult.md): the button on a question, what is sent and on
// whose plan, what came back, and its part of Settings. Keys start with "consult.".

import type { Entry } from "./entry";

export const consult = {
  "consult.name.openai": "GPT",
  "consult.name.anthropic": "Claude",
  "consult.name.meta": "Muse",
  "consult.sign.openai": "G",
  "consult.sign.anthropic": "C",
  "consult.sign.meta": "M",

  // the button
  "consult.ask": "Ask {names}",
  "consult.ask.first": "Ask another model",
  "consult.see": "See what {names} said",
  "consult.off": "Asking another model is off",

  // the sheet of the first press
  "consult.sheet": "Who else to ask",
  "consult.sheet.sent": "They read this question, its answers and what is decided so far. The project's name, your files and your records stay here.",
  "consult.sheet.uses": "On a plan it takes a little of that plan. On a key each call is billed.",
  "consult.sheet.stays": "Each is asked alone and once. The question stays yours to answer.",
  "consult.sheet.words": "What would be sent",
  "consult.sheet.go": "Ask",
  "consult.sheet.none": "Switch on at least one.",
  "consult.sheet.loading": "Looking at who is here…",
  "consult.settings": "Open Settings",
  "consult.failed": "This did not work: {reason}",

  // how a maker is reached
  "consult.way.claude_code": "Claude Code, on your Claude plan",
  "consult.way.codex": "Codex, on your ChatGPT plan",
  "consult.way.muse_code": "Muse Code, on your Meta plan",
  "consult.way.claude_api": "Your Anthropic key, each call billed",
  "consult.way.openai_api": "Your OpenAI key, each call billed",
  "consult.way.muse": "Your Meta key, each call billed",
  "consult.copy": "Copy",

  // the line under the question
  "consult.thinking": { one: "{names} is thinking. You can answer in the meantime.", other: "{names} are thinking. You can answer in the meantime." },
  "consult.stop": "Stop",
  "consult.one": "{name}, asked alone, chose {pick}.",
  "consult.same": "{names}, each asked alone, chose {pick}.",
  "consult.none.one": "{name} chose none of these.",
  "consult.none.same": "{names}, each asked alone, chose none of these.",
  "consult.differ": "They differ: {list}.",
  "consult.differ.first": "{name} chose {pick}",
  "consult.differ.next": "{name} {pick}",
  "consult.pick.none": "none of these",
  "consult.own": "{name} is not counted: Athena thinks with it.",
  "consult.silent": "{names} did not answer.",
  "consult.stopped": "Stopped before {names} answered.",
  "consult.earlier": "They were asked before this question changed.",
  "consult.simulated": "Simulated",
  "consult.why": "Why",

  // what each said
  "consult.reasons": "What they said",
  "consult.chose": "Chose {pick}",
  "consult.asked": "Thinking",
  "consult.notAsked": "Stopped",
  "consult.noAnswer": "No answer",
  "consult.sameMaker": "The same maker as Athena, not counted",
  "consult.warns": "Watch out: {text}",
  "consult.better": "It would rather say: {text}",
  "consult.take": "Put it in my own words",
  "consult.leave": "Leave it",
  "consult.taken": "In your own words",
  "consult.left": "Left",
  "consult.proposed": "{name} proposed this. Change it, or send it as it is.",
  "consult.sent": "What was sent",
  "consult.again": "Ask again",
  "consult.who": "Who is asked",

  // on an answer
  "consult.picked": "Chosen by {names}",

  // Settings, Engine
  "consult.set.title": "Who else she may ask",
  "consult.set.hint": "On a question you can press to see what another maker's model would choose and why. Nobody is asked without your press, and nothing they say is applied.",
  "consult.set.read": "Reading who is here…",
  "consult.set.ready": "Ready",
  "consult.set.notReady": "Not ready",
  "consult.set.simulated": "Simulated for now",
  "consult.set.since": "Allowed since {day}",
  "consult.set.taken": { one: "You took {n} answer of its own.", other: "You took {n} answers of its own." },
  "consult.set.model": "Model",
  "consult.set.effort": "How hard it thinks",
  "consult.set.check": "Check again",
  "consult.set.checking": "Checking…",
  "consult.set.checkHint": "Looks at the programs, sign-ins and models here. It asks no model anything.",
  "consult.set.seats": "Makers asked about one question, at most",
  "consult.set.wait": "Seconds to wait for their answers",
  "consult.effort.low": "Low",
  "consult.effort.medium": "Medium",
  "consult.effort.high": "High",
  "consult.effort.xhigh": "Very high",
  "consult.effort.max": "Highest",
} as const satisfies Record<string, Entry>;
