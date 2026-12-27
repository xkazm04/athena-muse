// The colours a person may choose, by name (docs/features/lumen.md, "Who decides which colour"). Keys start with "avatar.".

import type { Entry } from "./entry";

export const avatar = {
  "avatar.hue.own": "The light's own",
  "avatar.hue.rose": "Rose",
  "avatar.hue.copper": "Copper",
  "avatar.hue.amber": "Amber",
  "avatar.hue.moss": "Moss",
  "avatar.hue.jade": "Jade",
  "avatar.hue.sky": "Sky",
  "avatar.hue.iris": "Iris",
  "avatar.hue.orchid": "Orchid",
} as const satisfies Record<string, Entry>;
