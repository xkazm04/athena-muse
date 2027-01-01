// English words for the page of its own that a project added from a folder has (ADR 0240), beside its work view. Keys start with
// "front.". What stands on the page is the page's own.

import type { Entry } from "./entry";

export const front = {
  "front.switch": "Page or work",
  "front.switch.page": "Page",
  "front.switch.work": "Work",
  "front.first": "Open the project here from now on",
  "front.title": "Page of {name}",
  "front.from": "From {app}, {when}",
  "front.from.back": "An earlier one from {app}, back {when}",
  "front.before": "Take the one before",
  "front.off": "Take it off",
  "front.undo": "Undo",
  "front.putBack": "Put its page back",
  "front.newer": "Show what is new",
  "front.unread": "The project's folder could not be read",
  "front.left": { one: "{n} file is missing", other: "{n} files are missing" },
  "front.left.more": { one: "and {n} more", other: "and {n} more" },
  "front.problem": "That did not work.",
  "front.again": "Try again",
  "front.failed.unopened": "The project's page did not open: {why}",
  "front.failed.late": "The project's page did not open in time. Here is its work.",
  "front.failed.empty": "The project's page opened and showed nothing. Here is its work.",
  "front.failed.hung": "The project's page stopped answering twice. Here is its work.",
  "front.failed.flooded": "The project's page sent messages without a pause, so it was closed. Here is its work.",
  "front.failed.walls": "The project's page stays closed: Athena could not make sure on this computer that it reaches nothing outside. Here is its work.",
} as const satisfies Record<`front.${string}`, Entry>;
