// Arabic for her page in the app (en.avatar.ts). A draft: a native speaker has not reviewed it yet (ADR 0089).

import type { avatar as en } from "./en.avatar";
import type { ArEntry } from "./entry";

export const avatar = {
  "avatar.title": "Athena كما تراها",
  "avatar.steps": "ما يمكنك اختياره",
  "avatar.step.form": "هيئتها",
  "avatar.step.light": "ضوؤها",
  "avatar.step.colour": "لونك",
  "avatar.done": "تم",
  "avatar.form.here": "معك",

  "avatar.line.colour": "ولونك؟ يظهر على الأزرار والروابط والعلامات.",
  "avatar.line.colour.a": "جيد. إنه الآن على كل صفحة.",
  "avatar.line.colour.own": "إذن يقرر الضوء.",
  "avatar.line.colour.hers": "إذن لوني أنا.",

  "avatar.line.undrawn": "لا يستطيع هذا الحاسوب رسمي الآن. ما تختاره هنا أحتفظ به.",

  "avatar.wheel": "لونك، على امتداد الخط",
  "avatar.hues": "ألوان لها أسماء",
  "avatar.hue.own": "لون الضوء نفسه",
  "avatar.hue.hers": "لونها هي",
  "avatar.hue.rose": "وردي",
  "avatar.hue.copper": "نحاسي",
  "avatar.hue.amber": "كهرماني",
  "avatar.hue.moss": "طحلبي",
  "avatar.hue.jade": "يشمي",
  "avatar.hue.sky": "سماوي",
  "avatar.hue.iris": "سوسني",
  "avatar.hue.orchid": "أوركيدي",

  "avatar.who.you": "لونك",
  "avatar.who.you.sub": "الأزرار والروابط والعلامات. ويحتفظ كل مشروع بلونه.",
  "avatar.who.her": "هيئتها",
  "avatar.who.her.sub": "الوهج خلف الصفحات",
  "avatar.who.light": "ضوؤها",
  "avatar.who.light.sub": "الخلفية والكلمات وكل تحذير",
  "avatar.sample.place": "صفحاتك",
  "avatar.sample.words": "الكلمات تبقى كما هي.",
  "avatar.sample.go": "متابعة",
  "avatar.sample.later": "لاحقًا",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
