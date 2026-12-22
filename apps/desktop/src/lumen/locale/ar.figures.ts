// Arabic for the figures a report part draws in a blueprint's panel: a draft in Modern Standard Arabic for a
// native speaker to review (ADR 0089). A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs`
// lists them.

import type { figures as en } from "./en.figures";
import type { ArEntry } from "./entry";

export const figures = {
  "figures.kind.graph": "مخطط العمل",
  "figures.kind.gauge": "مقياس",
  "figures.kind.matrix": "مصفوفة أدلة",
  "figures.kind.map": "خريطة",
  "figures.kind.gallery": "معرض صور",

  "figures.empty.graph": "لا عمل لرسمه بعد.",
  "figures.empty.gauge": "لا قراءة لوضعها على مداها بعد.",
  "figures.empty.matrix": "لا نتائج بعد.",
  "figures.empty.map": "لا قراءة تذكر مكانها بعد.",
  "figures.empty.gallery": "لا صور بعد.",

  "figures.kinds.finding": { zero: "نتائج", one: "نتيجة", two: "نتيجتان", few: "نتائج", many: "نتيجة", other: "نتيجة" },
  "figures.field.claim": "المعيار",
  "figures.field.holds": "مدى ثبوته",
  "figures.field.quote": "الاقتباس",
  "figures.field.where": "المصدر",
  "figures.field.at": "تاريخ العثور",
  "figures.field.after": "ينتظر",
  "figures.field.caption": "التعليق",
  "figures.field.lat": "خط العرض",
  "figures.field.lon": "خط الطول",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
