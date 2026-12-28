// The words of the prototypes of this page, in Arabic. A draft for a native speaker to review.

import type { protoBook as en } from "./en.proto.book";
import type { ArEntry } from "./entry";

export const protoBook = {
  "pp.book.title": "كتابها",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
