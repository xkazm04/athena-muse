// The reports other people sent, in Arabic. A draft for a native speaker to review.

import type { sent as en } from "./en.sent";
import type { ArEntry } from "./entry";

export const sent = {
  "sent.all": "تقارير أرسلها إليك الناس",
  "sent.new": "جديد",
  "sent.more": "{n} أخرى",
  "sent.read": "مقروء",
  "sent.version": "النسخة {n}",
  "sent.versions": "نسخه",
  "sent.from": "أرسل {name} هذا إليك، {when}",
  "sent.close": "ضعه جانبًا",
  "sent.reading": "أفتحه",
  "sent.problem": "لا أستطيع فتحه الآن.",
  "sent.empty": "كل ما فيه عن شيء لا يُشارَك معك.",
  "sent.figures": "التقرير أُرسل إليك؛ وأرقامه من الآن، من نسختك من المشروع.",
  "sent.dropped": { zero: "لم يُترك أي جزء.", one: "جزء واحد عن شيء لا يُشارَك معك، لذلك تُرك.", two: "جزءان عن شيء لا يُشارَك معك، لذلك تُركا.", few: "{n} أجزاء عن شيء لا يُشارَك معك، لذلك تُركت.", many: "{n} جزءًا عن شيء لا يُشارَك معك، لذلك تُركت.", other: "{n} جزء عن شيء لا يُشارَك معك، لذلك تُركت." },
} as const satisfies Record<keyof typeof en, ArEntry>;
