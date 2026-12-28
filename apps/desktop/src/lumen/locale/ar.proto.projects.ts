// The words of the prototypes of this page, in Arabic. A draft for a native speaker to review.

import type { protoProjects as en } from "./en.proto.projects";
import type { ArEntry } from "./entry";

export const protoProjects = {
  "pp.projects.title": "المشاريع",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
