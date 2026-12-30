// English words for Athena renewing herself (ADR 0212): her line in the bar and her part of Settings. Keys start with
// "renewal.".

import type { Entry } from "./entry";

export const renewal = {
  "renewal.title": "Athena renews herself",
  "renewal.hint": "A newer Athena is tried, and started once work can pause.",

  // how it stands, in a few words
  "renewal.is.off": "Off",
  "renewal.is.cannot": "Not on this copy",
  "renewal.is.current": "On, the newest version runs",
  "renewal.is.trying": "Trying a newer version",
  "renewal.is.waiting": "A newer version is ready",
  "renewal.is.switching": "Starting again",
  "renewal.is.held": "On, something stands in the way",
  "renewal.is.failed": "On, the last one did not work",

  // off: what a yes means
  "renewal.off.look": "She looks for a newer version of herself at the address she was fetched from.",
  "renewal.off.try": "She tries it apart first, on a copy of your data.",
  "renewal.off.wait": "She waits for work to end, or pauses it, then starts again and goes on with it.",
  "renewal.off.starts": "She starts with Windows too: hidden in the tray, a minute after you sign in.",
  "renewal.off.back": "If the newer version fails, she goes back to the one from before.",
  "renewal.off.lets": "A yes lets code from this address run on this computer, as you, without asking each time:",
  "renewal.off.noOrigin": "The address she was fetched from is not known, so there is nothing to say yes to.",
  "renewal.hold": "Hold to let her",

  // on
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
  "renewal.stop": "Stop renewing herself",
  "renewal.about": "A copy that renews herself asks the address she was fetched from, and that question carries nothing of yours either.",
  "renewal.reading": "Reading whether she renews herself…",

  // the bar
  "renewal.ready": "A newer Athena is ready. She starts again when this work has ended, and goes on with it.",
  "renewal.ready.until": "A newer Athena is ready. She starts again when this work has ended, or at {time}, and goes on with it.",
  "renewal.ready.short": "A newer Athena is ready",
  "renewal.ready.short.until": "A newer Athena starts by {time}",
  "renewal.done": "Athena renewed herself",
  "renewal.open": "Open it in Settings",
  "renewal.away": "Put this line away",
} as const satisfies Record<string, Entry>;
