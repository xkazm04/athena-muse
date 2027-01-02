// English words for one project on several computers of one person (ADR 0206): in the project's own settings, on the
// card of an offer, and in the work view. Keys start with "both.". Why something cannot be, and what an earlier version
// said, come from the daemon and are shown beside these, never through them.

import type { Entry } from "./entry";

export const both = {
  "both.title": "Also on your other computers",
  "both.reading": "Looking at your other computers…",
  "both.problem": "How it stands on your other computers could not be read.",
  "both.refused": "That did not work.",
  "both.nobody": "No other computer of yours is connected.",
  "both.connect": "Connect one",
  "both.about": "Each computer has a whole copy and works alone. What you change on one follows on the other.",
  "both.put": "Put it on {name} too",

  // how the copy on another computer stands
  "both.is.offered": "Waits for your yes there",
  "both.is.declined": "You said no there",
  "both.is.in_step": "Both have the same",
  "both.is.catching_up": "One of the two still lacks something. It is on its way.",
  "both.is.away": "Cannot be reached now. What changes meanwhile follows later.",
  "both.is.ended": "Keeps its copy for itself now",
  "both.is.refused": "Does not let this computer in any more. Connect the two again.",
  "both.is.clock": "The clocks of the two are a day or more apart. Set the wrong one right.",
  "both.heard": "Both last had the same: {when}",

  // who does what nobody asked for by hand
  "both.charge": "{name} does the nights and routines.",
  "both.charge.here": "This computer does the nights and routines.",
  "both.charge.own": "Schedules and a live twin stay on the computer they were made on, and work only while it is in charge.",
  "both.charge.ask": "Take over here?",
  "both.charge.waits": "The schedules and a live twin made on {name} will wait until it is in charge again.",
  "both.charge.take": "Take over here",
  "both.charge.away": "Until {name} is reached again, it may do the same work too.",

  "both.stop": "Keep it only here",
  "both.stop.ask": "Keep it only here?",
  "both.stop.says": "Both keep their copy. What you change on one no longer follows on the other.",
  "both.stop.cancel": "Cancel",

  // what gave way because the same thing was changed on both
  "both.kept": { one: "{n} earlier version", other: "{n} earlier versions" },
  "both.kept.title": "Earlier versions",
  "both.kept.about": "The same thing was changed on two computers. The later change stands; the earlier one is kept here to read.",
  "both.kept.reading": "Reading the earlier versions…",
  "both.kept.problem": "The earlier versions could not be read.",
  "both.kept.none": "No earlier version is kept.",
  "both.kept.from": "Written on {name}",
  "both.kept.copy": "Copy",
  "both.what.goal": "Goal",
  "both.what.priority": "Priority",
  "both.what.record": "Record",
  "both.what.memory": "Memory",
  "both.what.space": "The project itself",
  "both.what.other": "Something in the project",

  // the card of an offer
  "both.offer": "{name} wants to have {project} here too.",
  "both.offer.notice": "{name} wants to have a project here too.",
  "both.offer.no": "No",
  "both.offer.yes": "Have it here too",
  "both.offer.taking": "Bringing it here…",
  "both.offer.wait": "Read it first; the button wakes in a moment.",
  "both.offer.reading": "Looking for its folder here…",
  "both.offer.problem": "The offer could not be read.",
  "both.offer.gone": "{name} does not offer it any more.",
  "both.offer.more": "Folder and way of working:",
  "both.offer.way.not": "none of its commands",
  "both.offer.folder": "Its folder on this computer",
  "both.offer.folder.none": "No folder here began with the same first version.",
  "both.offer.folder.other": "Another folder",
  "both.offer.folder.path": "Full path of the folder",
  "both.offer.folder.later": "Without a folder for now",
  "both.offer.way": "How runs work on {name}",
  "both.offer.way.setup": "Setup, before each run",
  "both.offer.way.checks": "Checks, after it",
  "both.offer.way.may": "An agent may run these too",
  "both.offer.way.no": "No commands",
  "both.offer.way.same": "Work here in the same way",
  "both.offer.way.signs": "With this you sign the commands above: they may run on this computer.",
  "both.offer.way.bare": "Runs there have no sandbox. For this computer you still agree to that in the project's own settings here.",

  // in the project
  "both.folder": "This project has a folder on {name} and none on this computer yet. Say where it is here.",
  "both.folder.several": "This project has a folder on another computer of yours and none on this one yet. Say where it is here.",
  "both.folder.name": "Use this folder",
  "both.run.on": "On {name}",
  "both.run.review": "It waits for your signature on {name}.",
  "both.goal.running": "Athena works on this on {name}.",
  "both.goal.review": "Its result waits for your signature on {name}.",
} as const satisfies Record<`both.${string}`, Entry>;
