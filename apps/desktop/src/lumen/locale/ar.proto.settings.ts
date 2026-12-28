// The words of the prototypes of this page, in Arabic. A draft for a native speaker to review.

import type { protoSettings as en } from "./en.proto.settings";
import type { ArEntry } from "./entry";

export const protoSettings = {
  "pp.settings.title": "الإعدادات",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
