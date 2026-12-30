// Arabic for the Athenas beside the fourteen (docs/features/athenas.md): a draft in Modern Standard Arabic for a native
// speaker to review (ADR 0089).

import type { athenas as en } from "./en.athenas";
import type { ArEntry } from "./entry";

export const athenas = {
  "athenas.nameless": "بلا اسم",

  // she says these, by what she is made of
  "athenas.line.embers": "جمر. يتوهج حين أتحدث.",
  "athenas.line.own": "هذه الهيئة لك.",

  // somebody else stands where she was chosen
  "athenas.chosen": "الهيئة المختارة",
  "athenas.why": "يتعذر عرض {name} الآن. {reason} وفي هذه الأثناء تظهر {other}.",
  "athenas.why.gone": "الملفات ليست على هذا الجهاز.",
  "athenas.why.broken": "في الملفات شيء يتعذر رسمه.",
  "athenas.why.later": "يحتاج ذلك إلى إصدار لاحق من التطبيق.",
  "athenas.why.away": "لم تصل الملفات بعد.",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
