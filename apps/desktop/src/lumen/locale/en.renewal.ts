// English words for Athena renewing herself (ADR 0212): what is told of it and her part of Settings. Keys start with
// "renewal.".

import type { Entry } from "./entry";

export const renewal = {
  "renewal.title": "Athena renews herself",
  "renewal.hint": "A newer Athena is tried, and started once work can pause.",

  // how it stands, in a few words
  "renewal.is.cannot": "Not as she runs now",
  "renewal.is.current": "The newest version runs",
  "renewal.is.trying": "Trying a newer version",
  "renewal.is.waiting": "A newer version is ready",
  "renewal.is.switching": "Starting again",
  "renewal.is.held": "Something stands in the way",
  "renewal.is.failed": "The last one did not work",

  "renewal.how": "She runs from her own folder, so she looks for newer versions by herself. Each one is tried apart first, on a copy of your data. She waits for work to end, or pauses it, and goes on with it afterwards. If the newer one fails, she goes back to the one from before.",

  "renewal.from": "New versions come from {origin}.",
  "renewal.says.current": "Nothing newer is there.",
  "renewal.says.trying": "She is trying version {version} apart, on a copy of your data. This one runs meanwhile.",
  "renewal.says.trying.some": "She is trying a newer version apart, on a copy of your data. This one runs meanwhile.",
  "renewal.says.switching": "She ends now and starts again, then goes on with her work.",
  "renewal.says.held": "Something stands in the way. She looks again by herself.",
  "renewal.says.failed": "Version {version} did not work, so the one from before runs. That one is not tried again; the next one is.",
  "renewal.says.failed.some": "The newer version did not work, so the one from before runs. That one is not tried again; the next one is.",
  "renewal.runs": "Version {version} runs.",
  "renewal.runs.since": "Version {version} runs since {when}.",
  "renewal.was": "Before it: {version}.",
  "renewal.starts": "She starts with Windows, a minute after you sign in. While nobody is signed in she does not run.",
  "renewal.newer": { one: "Version {version} is newer, by {n} change:", other: "Version {version} is newer, by {n} changes:" },
  "renewal.newer.some": "Version {version} is newer.",
  "renewal.what": "What is new in it, in the words of whoever made it",
  "renewal.more": { one: "and {n} more", other: "and {n} more" },
  "renewal.looked": "Last looked {when}.",
  "renewal.now": "Look now",
  "renewal.about": "A copy that runs from its own folder renews itself. It asks the address it was fetched from, and that question carries nothing of yours either. An installed copy never does: you download a newer one.",
  "renewal.reading": "Reading how it stands…",

  // what is told wherever the person is
  "renewal.ready": "A newer Athena is ready. She starts again when this work has ended, and goes on with it.",
  "renewal.ready.until": "A newer Athena is ready. She starts again when this work has ended, or at {time}, and goes on with it.",
  "renewal.done": "Athena renewed herself",
  "renewal.open": "Open it in Settings",
} as const satisfies Record<string, Entry>;
