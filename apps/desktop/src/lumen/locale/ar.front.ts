// Arabic for the page of its own that a project added from a folder has (ADR 0240). A labelled draft, as all Arabic here.

import type { en } from "./en";
import type { ArEntry } from "./entry";

export const front = {
  "front.switch": "الصفحة أو العمل",
  "front.switch.page": "الصفحة",
  "front.switch.work": "العمل",
  "front.first": "فتح المشروع هنا من الآن فصاعدًا",
  "front.title": "صفحة {name}",
  "front.from": "من {app}، {when}",
  "front.from.back": "صفحة سابقة من {app}، أُعيدت {when}",
  "front.before": "أخذ الصفحة السابقة",
  "front.off": "إزالة الصفحة",
  "front.undo": "تراجع",
  "front.putBack": "إعادة صفحته",
  "front.newer": "عرض الجديد",
  "front.unread": "تعذّرت قراءة مجلد المشروع",
  "front.left": { zero: "لا ملفات ناقصة", one: "ملف واحد ناقص", two: "ملفان ناقصان", few: "{n} ملفات ناقصة", many: "{n} ملفًا ناقصًا", other: "{n} ملف ناقص" },
  "front.left.more": { zero: "لا شيء غيرها", one: "وملف آخر", two: "وملفان آخران", few: "و{n} ملفات أخرى", many: "و{n} ملفًا آخر", other: "و{n} ملف آخر" },
  "front.problem": "لم ينجح ذلك.",
  "front.again": "حاول مجددًا",
  "front.failed.unopened": "لم تُفتح صفحة المشروع: {why}",
  "front.failed.late": "لم تُفتح صفحة المشروع في الوقت المتاح. إليك العمل فيه.",
  "front.failed.empty": "فُتحت صفحة المشروع ولم تعرض شيئًا. إليك العمل فيه.",
  "front.failed.hung": "توقفت صفحة المشروع عن الاستجابة مرتين. إليك العمل فيه.",
  "front.failed.flooded": "أرسلت صفحة المشروع رسائل بلا توقف، لذلك أُغلقت. إليك العمل فيه.",
  "front.failed.walls": "تبقى صفحة المشروع مغلقة: لم تستطع Athena التأكد على هذا الحاسوب من أنها لا تصل إلى شيء خارجها. إليك العمل فيه.",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
