// English words for a built-up project's workspace in Use (the golden track): the blueprint's panels on
// the stage, each waiting for its first reading or drawn from the report, and what counts the panels that
// did not fit. Keys start with "golden." so no two files can claim the same one.

import type { Entry } from "./entry";

export const golden = {
  // the head
  "golden.kicker.panels": { one: "{n} panel", other: "{n} panels" },
  "golden.source.unread": "Read-only, signed with the build-up; not read yet",
  // a panel waiting for its first reading (L0)
  "golden.wait.from": "Not read yet · from {list}",
  "golden.wait.none": "Not read yet · from what you tell Athena",
  "golden.wait.what": "Will show {what}",
  "golden.wait.tag": "Waiting",
  "golden.wait.feeds": "Feeds {list}",
  // its column (L1)
  "golden.more.lead": "{label} will show {what} once Athena has read {list}. Nothing is read yet, so nothing is drawn: no figure here is guessed.",
  "golden.more.leadNone": "{label} will show {what} from what you tell Athena. Nothing is read yet, so nothing is drawn: no figure here is guessed.",
  "golden.more.reads": "Reads",
  "golden.more.feeds": "Feeds",
  "golden.more.why": "Why it is here",
  "golden.more.always": "Every plan for this request has it.",
  "golden.more.how.you": "your answer",
  "golden.more.how.athena": "Athena decided",
  "golden.more.how.assumed": "assumed, to confirm",
  "golden.more.how.note": "your own words",
  "golden.more.how.memory": "an earlier round",
  "golden.more.readOnly": "read-only",
  "golden.more.signed": "waits for your signature",
  "golden.more.live": "Athena does it",
  "golden.more.from": "From the build-up you signed, {when}",
  "golden.more.reading": "Reading the build-up…",
  "golden.more.problem": "Could not read the build-up it came from",
  "golden.more.retry": "Try again",
  "golden.more.stats.sources": "Sources",
  "golden.more.stats.outputs": "Outputs",
  "golden.more.stats.state": "State",
  "golden.more.state.waiting": "Not read yet",
  // what each drawing will show
  "golden.what.graph": "how the parts connect",
  "golden.what.dist": "how the outcomes spread",
  "golden.what.list": "the items, in order",
  "golden.what.spark": "each signal over time",
  "golden.what.lanes": "each lane's progress",
  "golden.what.map": "the places on a map",
  "golden.what.image": "the picture, marked up",
  "golden.what.triptych": "the candidates side by side",
  "golden.what.matrix": "each criterion against the evidence",
  "golden.what.curve": "the trade-off as a curve",
  "golden.what.flow": "where each item goes",
  "golden.what.doc": "the draft, line by line",
  "golden.what.people": "the people and where each stands",
  "golden.what.range": "a range with its middle",
  "golden.what.steps": "the steps and what each changes",
  "golden.what.timeline": "the milestones on a timeline",
  "golden.what.gallery": "the pictures, to pick from",
  "golden.what.check": "each check and how it went",
  "golden.what.gauge": "one figure against its mark",
  "golden.what.code": "the changes, with their risk",
  "golden.what.question": "what is still open",
  // the panel that counts what did not fit
  "golden.spare.title": { one: "{n} more panel", other: "{n} more panels" },
  "golden.spare.line": "Open one to read it at full size",
  "golden.spare.open": "Open {name}",
  "golden.list.more": "+{n}",
  // a distribution's answer: where most readings fall, then what it rests on
  "golden.bins.line": { one: "where most of {n} reading falls", other: "where most of {n} readings fall" },
} as const satisfies Record<string, Entry>;
