// Arabic for the layer under a checklist line: a draft in Modern Standard Arabic for a native speaker to
// review (ADR 0089). A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { detail as en } from "./en.detail";
import type { ArEntry } from "./entry";

export const detail = {} satisfies Partial<Record<keyof typeof en, ArEntry>>;
