// Arabic for a need's reply in threads: a draft in Modern Standard Arabic for a native speaker to review
// (ADR 0089). A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { threads as en } from "./en.threads";
import type { ArEntry } from "./entry";

export const threads = {
  "threads.slot.building": "قيد البناء",
  "threads.slot.waiting": "في الانتظار",
  "threads.slot.buildingLine": "يُبنى هذا {kind} الآن…",
  "threads.slot.waitingLine": "ينتظر دوره في البناء",
  "threads.slot.notBuilt": "انتهى الرد قبل أن يُبنى هذا الجزء.",
  "threads.kind.table": "الجدول",
  "threads.kind.checklist": "قائمة التحقق",
  "threads.kind.timeline": "الخط الزمني",
} satisfies Partial<Record<keyof typeof en, ArEntry>>;
