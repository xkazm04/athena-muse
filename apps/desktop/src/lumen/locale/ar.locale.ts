// Arabic for choosing the language: a draft in Modern Standard Arabic for a native speaker to review
// (ADR 0089). A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { locale as en } from "./en.locale";
import type { ArEntry } from "./entry";

export const locale = {
  "locale.head": "اللغة",
  "locale.sub": "تُحفظ مع إعداداتك، وتتبعها النافذة كلها؛ والعربية تُقرأ من اليمين إلى اليسار.",
  "locale.en": "English",
  "locale.en.sub": "الافتراضية",
  "locale.ar": "العربية",
  "locale.ar.sub": "من اليمين إلى اليسار",
  "locale.ar.draft": "الترجمة العربية مسودة أولى، بانتظار مراجعة متحدث أصلي باللغة.",
  "locale.voice.english": "الأصوات تتحدث الإنجليزية حاليًا، لذا تُسمع العينات بالإنجليزية.",
  "locale.unreachable": "خدمة Athena في الخلفية غير متاحة.",
  "locale.problem": "حدث خطأ ما.",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
