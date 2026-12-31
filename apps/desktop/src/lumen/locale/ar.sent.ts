// The reports other people sent, in Arabic. A draft for a native speaker to review.

import type { sent as en } from "./en.sent";
import type { ArEntry } from "./entry";

export const sent = {
  "sent.all": "تقارير أرسلها إليك الناس",
  "sent.people": "من أرسل إليك تقريرًا",
  "sent.new": "جديد",
  "sent.read": "مقروء",
  "sent.version": "النسخة {n}",
  "sent.versions": "نسخه",
  "sent.count": { zero: "لا نسخ", one: "نسخة واحدة", two: "نسختان", few: "{n} نسخ", many: "{n} نسخة", other: "{n} نسخة" },
  "sent.from": "أرسل {name} هذا إليك، {when}",
  "sent.star": "أرسل {name} تقريرًا، {when}: {title}",
  "sent.close": "ضعه جانبًا",
  "sent.compare": "بجانب الذي قبله",
  "sent.came": "جديد",
  "sent.went": "لم يعد موجودًا",
  "sent.reading": "أفتحه",
  "sent.problem": "لا أستطيع فتحه الآن.",
  "sent.empty": "كل ما فيه عن شيء لا يُشارَك معك.",
  "sent.figures": "التقرير أُرسل إليك؛ وأرقامه من الآن، من نسختك من المشروع.",
  "sent.dropped": { zero: "لم يُترك أي جزء.", one: "جزء واحد عن شيء لا يُشارَك معك، لذلك تُرك.", two: "جزءان عن شيء لا يُشارَك معك، لذلك تُركا.", few: "{n} أجزاء عن شيء لا يُشارَك معك، لذلك تُركت.", many: "{n} جزءًا عن شيء لا يُشارَك معك، لذلك تُركت.", other: "{n} جزء عن شيء لا يُشارَك معك، لذلك تُركت." },
  "sent.friend": { zero: "لا تقارير", one: "تقرير واحد", two: "تقريران", few: "{n} تقارير", many: "{n} تقريرًا", other: "{n} تقرير" },
  "sent.friend.new": "تقرير جديد",
  "sent.try": "التقارير",
  "sent.try.letters": "رسائل",
  "sent.try.stars": "نجوم",
  "sent.try.people": "الناس",
} as const satisfies Record<keyof typeof en, ArEntry>;
