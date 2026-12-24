// Arabic for the gaps package: a draft in Modern Standard Arabic for a native speaker to review (ADR 0089).
// A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { gaps as en } from "./en.gaps";
import type { ArEntry } from "./entry";

export const gaps = {
  "gaps.ledger.after.title": "محسوب من المجموع أعلاه، فلا يُجمع",
  "gaps.whole.more": { zero: "لا مزيد", one: "{n} آخر", two: "{n} آخران", few: "{n} أخرى", many: "{n} أخرى", other: "{n} أخرى" },
  "gaps.whole.all.title": "اعرض كل سطر؛ يمرّر الجزء",
  "gaps.whole.more.title": "افتح اللوحة لقراءة كل سطر",
} satisfies Partial<Record<keyof typeof en, ArEntry>>;
