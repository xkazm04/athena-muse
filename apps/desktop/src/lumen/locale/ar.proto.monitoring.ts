// The words of the prototypes of this page, in Arabic. A draft for a native speaker to review.

import type { protoMonitoring as en } from "./en.proto.monitoring";
import type { ArEntry } from "./entry";

export const protoMonitoring = {
  "pp.monitoring.title": "المراقبة",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
