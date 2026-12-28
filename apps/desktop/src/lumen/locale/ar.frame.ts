// Arabic for what the closed frame around a page of hers says: marks, questions before something leaves, the past of a record: a draft in Modern
// Standard Arabic for a native speaker to review (ADR 0089). A key left out reads the English.

import type { frame as en } from "./en.frame";
import type { ArEntry } from "./entry";

export const frame = {} satisfies Partial<Record<keyof typeof en, ArEntry>>;
