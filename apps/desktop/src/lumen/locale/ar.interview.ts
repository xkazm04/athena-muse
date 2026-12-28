// Arabic for the talk a project begins with: a draft in Modern
// Standard Arabic for a native speaker to review (ADR 0089). A key left out reads the English.

import type { interview as en } from "./en.interview";
import type { ArEntry } from "./entry";

export const interview = {} satisfies Partial<Record<keyof typeof en, ArEntry>>;
