// Arabic for a project's own page: the line under it, its versions, the plain view: a draft in Modern
// Standard Arabic for a native speaker to review (ADR 0089). A key left out reads the English.

import type { pages as en } from "./en.pages";
import type { ArEntry } from "./entry";

export const pages = {} satisfies Partial<Record<keyof typeof en, ArEntry>>;
