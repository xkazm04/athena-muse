// Arabic for what is typed under a page, and what is taken away from it: a draft in Modern
// Standard Arabic for a native speaker to review (ADR 0089). A key left out reads the English.

import type { say as en } from "./en.say";
import type { ArEntry } from "./entry";

export const say = {
  "say.way": "كيف تغيّر Athena هذه الصفحة",
  "say.way.do.says": "من الآن أغيّر هذه الصفحة فورًا، والتراجع يعيدها.",
  "say.way.ask.says": "من الآن أعرض عليك أولًا، ولا يتغير شيء حتى تأخذه.",
  "say.name": "ما تقوله Athena عن هذه الصفحة",
  "say.hint": "أخبر هذه الصفحة بشيء، أو غيّرها، أو اسأل…",
  "say.reads": "Athena تقرأ ما كتبته.",
  "say.refused": "لم يصل هذا إلى Athena. كلماتك ما زالت في الحقل.",
  "say.tries": "ستتغير الصفحة نفسها بعد لحظات.",
  "say.ready": "الصفحة المعدّلة جاهزة.",
  "say.show": "اعرضها",
  "say.taken": "أصبح في الصفحة الآن.",
  "say.unknown": "غير معروف بعد",
  "say.nothing": "لا شيء",
  "say.offers": "ما تقترحه Athena، بضغطة واحدة لكل اقتراح",
  "say.sure": "نعم، غيّره",
  "say.not_sure": "اتركه كما هو",
  "say.as_it_was": "يبقى كما هو.",
  "say.waits": "لم يتغير شيء بعد.",
  "say.draft": "(مسودة من Athena)",
  "say.part.stand": "ما تحفظه هذه الصفحة",
  "say.part.page": "الصفحة نفسها",
  "say.take": "للأخذ معك",
  "say.take.none": "لم يؤخذ شيء بعد. ما تعطيك إياه الصفحة كملف يظهر هنا.",
  "say.take.text": "نص",
  "say.take.table": "جدول",
  "say.take.calendar": "أيام للتقويم",
  "say.take.paper": "ورقة للطباعة",
  "say.take.save": "حفظ نسخة",
  "say.take.save.of": "حفظ نسخة من {name}",
  "say.take.saved": "نسخة من {name} موجودة الآن مع تنزيلاتك.",
  "say.take.leave": "حذف",
  "say.take.leave.of": "حذف {name}",
  "say.take.sure": "نعم، احذفه",
  "say.take.sure.of": "نعم، احذف {name}",
  "say.take.gone": "حُذف {name}.",
  "say.take.message": "إلى {to}\n\n{words}",
} satisfies Partial<Record<keyof typeof en, ArEntry>>;
