// English words for the background service: the starting screen and the line while it is away. Keys start
// with "service.".

import type { Entry } from "./entry";

export const service = {
  "service.waking": "Waking Athena",
  "service.slow": "This is taking longer than usual. Athena is still waiting for her background service.",
  "service.retry": "Try again",
  "service.reconnecting": "Reconnecting to Athena. What you see may be out of date.",
  "service.renewing": "Athena is renewing herself. She will be back in a moment and goes on with her work.",
  "service.why.folder": "Athena could not prepare her data folder.",
  "service.why.runtime": "A part of Athena that came with the installer is missing or does not start. Install Athena again; what you have with her stays.",
  "service.why.spawn": "Athena's background service could not start. Is uv installed and on the path?",
  "service.why.exited": "Athena's background service stopped at start.",
  "service.why.stopped": "Athena's background service stopped and did not stay up when started again.",
  "service.why.stuck": "An earlier background service may still be running on this data folder, so no second one was started.",
  "service.lastWords": "Its last words:",
} as const satisfies Record<string, Entry>;
