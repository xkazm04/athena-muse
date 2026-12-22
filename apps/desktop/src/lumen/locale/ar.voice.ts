// Arabic for speaking and hearing on this computer, a draft for a native speaker (ADR 0089). Empty while
// the English is; `node apps/desktop/scripts/locale-missing.mjs` lists what it lacks.

import type { voice as en } from "./en.voice";
import type { ArEntry } from "./entry";

export const voice = {} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
