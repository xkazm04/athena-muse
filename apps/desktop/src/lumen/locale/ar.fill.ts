// Arabic for the page being filled: a draft in Modern
// Standard Arabic for a native speaker to review (ADR 0089). A key left out reads the English.

import type { fill as en } from "./en.fill";
import type { ArEntry } from "./entry";

export const fill = {} satisfies Partial<Record<keyof typeof en, ArEntry>>;
