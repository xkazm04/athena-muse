// Arabic for the conversation outside any project: a draft in Modern Standard Arabic for a native speaker to
// review (ADR 0089). A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { partner as en } from "./en.partner";
import type { ArEntry } from "./entry";

export const partner = {
  "partner.title": "أنت وAthena",
  "partner.thread": "ما دار بينكما، والأحدث في الأسفل",
  "partner.reading": "جارٍ قراءة ما دار بينكما…",
  "partner.problem": "تعذّرت قراءة ما دار بينكما.",
  "partner.ask": "قل أي شيء: خاطرة، أو مشاريعك، أو شيئًا جديدًا",
  "partner.earlier": "عرض ما قبله",
  "partner.you": "قلت:",
  "partner.app": "سأل {app}:",
  "partner.her": "قالت Athena:",
  "partner.writing": "ردّها في الطريق…",
  "partner.unanswered": "لا رد على هذا بعد.",
  "partner.again": "اسأل مجددًا",
  "partner.settings": "فتح الإعدادات",
  "partner.blocked": "لا يمكنها الرد الآن: {why}",

  "partner.none": "تحدّث مع Athena عن أي شيء. هي ترى مشاريعك، وما هو شخصي يبقى بينكما.",
  "partner.try": "للبداية",
  "partner.try.free": "لنتحدث قليلًا فحسب",
  "partner.try.projects": "كيف حال مشاريعي؟",
  "partner.try.new": "لديّ فكرة لشيء جديد",

  "partner.did": {
    zero: "{what}",
    one: "{what}، وخطوة أخرى",
    two: "{what}، وخطوتان أخريان",
    few: "{what}، و{n} خطوات أخرى",
    many: "{what}، و{n} خطوة أخرى",
    other: "{what}، و{n} خطوة أخرى",
  },
  "partner.card.waiting": "بانتظار توقيعك",
  "partner.card.approved": "وُقّعت",
  "partner.card.declined": "رُفضت",
  "partner.card.superseded": "حلّت محلها بطاقة أحدث",
  "partner.card.gone": "بطاقة قدّمتها، وقد حُسم أمرها",

  "partner.about.none": "بيننا",
  "partner.about.free": "مجرد حديث",
  "partner.about.projects": "كل المشاريع",
  "partner.about.project": "أحد المشاريع",
  "partner.about.new": "شيء جديد",
  "partner.about.change": "موضوع هذا الحديث: {what}. تغييره",
  "partner.about.running": "موضوع هذا الحديث: {what}. يمكنك تغييره حين يصل ردّها",
  "partner.about.ask": "عمّ كان هذا الحديث؟",
  "partner.about.hint": "يتذكر المشروع ما كان عنه. وما عدا ذلك يبقى بينكما.",
  "partner.about.problem": "تعذّر التغيير.",

  "partner.begin.page": "الإجابة في صفحة",
  "partner.begin.project": "بدء هذا المشروع",
  "partner.begin.starting": "جارٍ البدء…",
  "partner.begin.done": "بدأ",
  "partner.begin.page.problem": "تعذّر بدء الصفحة.",
  "partner.begin.project.problem": "تعذّر بدء المشروع.",
  "partner.begin.page.line": "يمكنها الإجابة عن هذا في صفحة، من الرئيسية: {text}",
  "partner.begin.project.line": "يمكنها بدء مشروع من هذا، من الرئيسية: {text}",

  "partner.opening": "لافتتاح اليوم",
  "partner.open": "فتح {name}",

  "partner.sight": "يمكن لـAthena قراءة هذا المشروع حين تتحدثان خارجه",
  "partner.sight.on": "حين تتحدث معها في الرئيسية، يمكنها النظر فيه",
  "partner.sight.off": "أغلقته أنت: هناك تعرف اسمه ولا شيء أكثر",
  "partner.sight.local": "مغلق: يعمل هذا المشروع على نموذج في هذا الحاسوب بخلاف تلك المحادثة، فكانت كلماته ستغادر الحاسوب",
  "partner.sight.problem": "تعذّر التغيير.",

  "partner.mem.personal": "بينكما",
  "partner.mem.personal.who": "لا يجدها أي مشروع أو وكيل أو تطبيق",
  "partner.mem.about": "عن {name}",
  "partner.mem.about.who": "لا يجدها أي مشروع آخر",
  "partner.mem.f.who": "من يجدها غيركما",
  "partner.mem.personal.whole": "لا أحد. لا يجدها أي مشروع أو وكيل أو تطبيق، وتبقى على هذا الحاسوب.",
  "partner.mem.about.whole": "{name} وحده، ما دامت معلومات المساحة الأساسية تصل إليه.",
  "partner.mem.project": "أحد مشاريعك",
} satisfies Partial<Record<keyof typeof en, ArEntry>>;
