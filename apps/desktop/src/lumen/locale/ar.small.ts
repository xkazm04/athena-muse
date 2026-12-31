// نافذتها الصغيرة والاختصار الذي يستدعيها (ADR 0225).
import type { small as en } from "./en.small";

export const small: Record<keyof typeof en, string> = {
  "small.keys": "اختصار نافذتها الصغيرة",
  "small.keys.hint": "اضغطه في أي برنامج، فتجدها أمامك.",
  "small.keys.none": "بلا اختصار",
  "small.keys.none.hint": "لا اختصار لها الآن. تُفتح نافذتها الصغيرة من هنا فقط.",
  "small.keys.taken": "برنامج آخر يستخدم {keys}، لذلك لا يفتح نافذتها.",
  "small.keys.taken.hint": "خذ اختصارًا متاحًا، أو اضغط مفاتيح تختارها.",
  "small.keys.unfit": "يحتاج الاختصار إلى Ctrl أو Alt معه، حتى لا يفقد أي برنامج آخر مفتاحًا.",
  "small.keys.use": "استخدم {keys}",
  "small.keys.change": "تغييره",
  "small.keys.choose": "اختيار واحد",
  "small.keys.press": "اضغط المفاتيح الجديدة",
  "small.keys.off": "بلا اختصار",
  "small.keys.open": "فتحها الآن",

  "small.title": "Athena مصغّرة",
  "small.say": "قل أي شيء",
  "small.open": "افتح في النافذة",
  "small.shown": "أرفقت بها أرقامًا، وتجدها في النافذة.",
  "small.voice": "الصوت في الإعدادات",
  "small.unmet": "لم تتعارفا بعد. يبدأ ذلك في النافذة.",
  "small.meet": "تعرّف إلى Athena",
  "small.command": "تُضاف المفاتيح وتُزال في النافذة الرئيسية.",
  "small.look": "انظر إليه",
};
