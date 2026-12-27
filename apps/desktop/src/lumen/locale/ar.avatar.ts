// The colours a person may choose, by name (docs/features/lumen.md, "Who decides which colour"). Keys start with "avatar.".

import type { avatar as en } from "./en.avatar";
import type { ArEntry } from "./entry";

export const avatar = {
  "avatar.hue.own": "لون الضوء نفسه",
  "avatar.hue.rose": "وردي",
  "avatar.hue.copper": "نحاسي",
  "avatar.hue.amber": "كهرماني",
  "avatar.hue.moss": "طحلبي",
  "avatar.hue.jade": "يشمي",
  "avatar.hue.sky": "سماوي",
  "avatar.hue.iris": "سوسني",
  "avatar.hue.orchid": "أوركيدي",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
