// What she keeps and knows, shown in other ways, in Arabic. A draft for a native speaker to review.

import type { keeps as en } from "./en.keeps";
import type { ArEntry } from "./entry";

export const keeps = {
  "keeps.talk": "تحدّث معي عنه",
  "keeps.room": { zero: "لا مكان لمزيد مما هو دائم هنا", one: "يبقى مكان لحرف واحد مما هو دائم هنا", two: "يبقى مكان لحرفين مما هو دائم هنا", few: "يبقى مكان لـ{n} أحرف مما هو دائم هنا", many: "يبقى مكان لـ{n} حرفًا مما هو دائم هنا", other: "يبقى مكان لـ{n} حرف مما هو دائم هنا" },
  "keeps.sort": "رتّب حسب: {what}",
  "keeps.words": "الكلمات",
  "keeps.find": "ابحث في ما أحتفظ به",
  "keeps.project": "المشروع",
  "keeps.option": "{name} ({n})",
  "keeps.by": "المصدر",
  "keeps.which": "يسري",
  "keeps.which.always": "دائمًا",
  "keeps.which.changed": "تغيّر",
  "keeps.since": "منذ",
  "keeps.shown": "{from} إلى {to} من {n}",
  "keeps.page.before": "الصفحة السابقة",
  "keeps.page.after": "الصفحة التالية",
  "keeps.of": "المزيد عن {name}",
  "keeps.of.you": "ما تركته وما رتّبته",
  "keeps.reach": "من يجده",
  "keeps.reach.us": "بيننا نحن الاثنين",
  "keeps.reach.one": "مشروع واحد",
  "keeps.reach.all": "كل مشروع",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
