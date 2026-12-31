// English words of the notices (ADR 0227): the stack over the page and the place in the bar. What each says is its
// feature's own. Keys start with "notices.".

import type { Entry } from "./entry";

export const notices = {
  "notices.name": "Notifications",
  "notices.waits": { one: "{n} notification waits", other: "{n} notifications wait" },
  "notices.none": "Nothing waits for you.",
  "notices.more": { one: "{n} more", other: "{n} more" },
  "notices.away": "Dismiss",
  "notices.away.all": "Dismiss all",
  "notices.aside": "Put it aside for now",
  "notices.see": "See it",
  "notices.read": "Read it",
  "notices.project": "Open the project",
  "notices.sign": { one: "{n} thing waits for your signature.", other: "{n} things wait for your signature." },
} as const satisfies Record<string, Entry>;
