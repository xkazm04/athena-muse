// Arabic for the decision panel: a draft in Modern Standard Arabic for a native speaker to review (ADR 0089).
// A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { decision as en } from "./en.decision";
import type { ArEntry } from "./entry";

export const decision = {
  "decision.draft": "مشروع مسودة",
  "decision.slot.later": "يُرسم بعد إجاباتك",
  "decision.slot.laterLine": "ينتظر إجاباتك",

  "decision.title": "القرارات",
  "decision.open": {
    zero: "لا أسئلة مفتوحة",
    one: "سؤال واحد مفتوح",
    two: "سؤالان مفتوحان",
    few: "{n} أسئلة مفتوحة",
    many: "{n} سؤالًا مفتوحًا",
    other: "{n} سؤال مفتوح",
  },
  "decision.small": "صغّر اللوحة",
  "decision.small.title": "صغّرها وانظر إلى الصفحة (Escape)",
  "decision.questions": "الأسئلة",
  "decision.retry": "حاول مرة أخرى",
  "decision.pill": "افتح القرارات",
  "decision.pill.open": {
    zero: "لا أسئلة مفتوحة",
    one: "سؤال واحد مفتوح",
    two: "سؤالان مفتوحان",
    few: "{n} أسئلة مفتوحة",
    many: "{n} سؤالًا مفتوحًا",
    other: "{n} سؤال مفتوح",
  },
  "decision.pill.draft": "مشروع مسودة: القرارات",
  "decision.pill.title": "افتح لوحة القرارات مرة أخرى",

  "decision.reopen": "افتح هذا السؤال مرة أخرى",
  "decision.answered": "أُجيب عنه",
  "decision.fold": "اطوِه",
  "decision.thread": "ما قيل عنه",
  "decision.approach.usual": "المعتاد",
  "decision.approach.economic": "اقتصادي",
  "decision.approach.special": "مميّز",
  "decision.cost": "{cost}",
  "decision.cost.title": "تكلفته كما تقدّرها",
  "decision.picture.generated": "مولَّدة",
  "decision.picture.failed": "لا صورة",
  "decision.picture.loading": "صورة…",
  "decision.say.placeholder": "قل شيئًا عن هذا السؤال",
  "decision.say.label": "قل شيئًا عن: {ask}",
  "decision.say.send": "أرسل",
  "decision.say.wait": "تفكّر…",
  "decision.say.problem": "تعذّر الرد على ما قلته.",

  "decision.keep.ask": "هل أحتفظ بهذا مشروعًا؟",
  "decision.keep.static": "احتفظ به مشروعًا",
  "decision.keep.static.note": "له نهاية: خطة تُنجَز، ويبقى حتى يكتمل.",
  "decision.keep.open": "احتفظ به مفتوحًا",
  "decision.keep.open.note": "يستمر: شيء يُرعى وينمو، بلا موعد نهاية.",
  "decision.keep.none": "ليس الآن",
  "decision.keep.none.note": "يبقى حاجةً ويمضي وحده بعد أيامه.",
  "decision.keep.suggested": "اقتراحها",
} satisfies Partial<Record<keyof typeof en, ArEntry>>;
