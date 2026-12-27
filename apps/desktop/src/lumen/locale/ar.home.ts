// Her words in the corner (ADR 0116), and Home's, in Arabic. A draft for a native speaker to review.

import type { home as en } from "./en.home";
import type { ArEntry } from "./entry";

export const home = {
  "her.resting": "هنا",
  "her.listening": "تستمع",
  "her.working": "تعمل",
  "her.working.in": "تعمل في {name}",
  "her.speaking": "تتحدث",
  "her.stuck": "لا يمكن الوصول إليها",
  "her.waits": {
    zero: "لا شيء بانتظارك",
    one: "أمر واحد بانتظارك",
    two: "أمران بانتظارك",
    few: "{n} أمور بانتظارك",
    many: "{n} أمرًا بانتظارك",
    other: "{n} أمر بانتظارك",
  },
  "her.home": "Athena: {how}. الذهاب إليها",
  "her.home.title": "نقرة: الصفحة الرئيسية. ضغط مطوّل: التحدث إلى Athena",

  // when Home cannot be read
  "home.problem": "لا أستطيع قراءة يومك الآن.",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
