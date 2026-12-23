// Arabic for the decision panel: a draft in Modern Standard Arabic for a native speaker to review (ADR 0089).
// A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { decision as en } from "./en.decision";
import type { ArEntry } from "./entry";

export const decision = {} satisfies Partial<Record<keyof typeof en, ArEntry>>;
