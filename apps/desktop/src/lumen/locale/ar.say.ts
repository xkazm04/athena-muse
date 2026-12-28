// Arabic for what is typed under a page, and what is taken away from it: a draft in Modern
// Standard Arabic for a native speaker to review (ADR 0089). A key left out reads the English.

import type { say as en } from "./en.say";
import type { ArEntry } from "./entry";

export const say = {} satisfies Partial<Record<keyof typeof en, ArEntry>>;
