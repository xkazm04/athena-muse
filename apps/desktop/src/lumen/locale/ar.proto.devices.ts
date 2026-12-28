// The words of the prototypes of this page, in Arabic. A draft for a native speaker to review.

import type { protoDevices as en } from "./en.proto.devices";
import type { ArEntry } from "./entry";

export const protoDevices = {
  "pp.devices.title": "الأجهزة",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
