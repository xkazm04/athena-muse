// Arabic for bringing a file into a project: a draft in Modern
// Standard Arabic for a native speaker to review (ADR 0089). A key left out reads the English.

import type { bring as en } from "./en.bring";
import type { ArEntry } from "./entry";

export const bring = {} satisfies Partial<Record<keyof typeof en, ArEntry>>;
