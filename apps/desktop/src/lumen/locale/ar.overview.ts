// Arabic for the blueprint graphic of a need's page: a draft in Modern Standard Arabic for a native speaker to
// review (ADR 0089). A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { overview as en } from "./en.overview";
import type { ArEntry } from "./entry";

export const overview = {
  "overview.kind": "مخطط",
  "overview.drawing": "قيد الرسم",
  "overview.empty": "لا شيء في المخطط بعد.",
} satisfies Partial<Record<keyof typeof en, ArEntry>>;
