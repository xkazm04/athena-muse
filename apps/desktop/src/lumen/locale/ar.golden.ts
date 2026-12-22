// Arabic for a built-up project's workspace in Use, a draft for a native speaker (ADR 0089). A panel is
// لوحة (feminine), so what it "will show" is ستعرض; `{what}` is one of the golden.what.* phrases, said as
// the verb's object.

import type { golden as en } from "./en.golden";
import type { ArEntry } from "./entry";

export const golden = {
  // the head
  "golden.kicker.panels": { zero: "لا لوحات", one: "لوحة واحدة", two: "لوحتان", few: "{n} لوحات", many: "{n} لوحة", other: "{n} لوحة" },
  "golden.source.unread": "للقراءة فقط، ووُقّع مع البناء؛ لم يُقرأ بعد",
  // a panel waiting for its first reading (L0)
  "golden.wait.from": "لم تُقرأ بعد · من {list}",
  "golden.wait.none": "لم تُقرأ بعد · مما تقوله لـ Athena",
  "golden.wait.what": "ستعرض {what}",
  "golden.wait.feeds": "تغذّي {list}",
  // its column (L1)
  "golden.more.lead": "ستعرض لوحة {label} {what} بعد أن تقرأ Athena {list}. لم يُقرأ شيء بعد، فلم يُرسم شيء: ولا رقم هنا مُخمَّن.",
  "golden.more.leadNone": "ستعرض لوحة {label} {what} مما تقوله لـ Athena. لم يُقرأ شيء بعد، فلم يُرسم شيء: ولا رقم هنا مُخمَّن.",
  "golden.more.reads": "ما تقرؤه",
  "golden.more.feeds": "ما تغذّيه",
  "golden.more.why": "سبب وجودها هنا",
  "golden.more.always": "كل خطة لهذا الطلب تتضمنها.",
  "golden.more.how.you": "إجابتك",
  "golden.more.how.athena": "قرار Athena",
  "golden.more.how.assumed": "افتراض، يحتاج إلى تأكيد",
  "golden.more.how.note": "كلماتك",
  "golden.more.how.memory": "جولة سابقة",
  "golden.more.readOnly": "للقراءة فقط",
  "golden.more.signed": "تنتظر توقيعك",
  "golden.more.live": "تتولاه Athena",
  "golden.more.from": "من البناء الذي وقّعته، {when}",
  "golden.more.reading": "جارٍ قراءة البناء…",
  "golden.more.problem": "تعذّرت قراءة البناء الذي جاءت منه",
  "golden.more.retry": "إعادة المحاولة",
  "golden.more.stats.sources": "المصادر",
  "golden.more.stats.outputs": "المخرجات",
  "golden.more.stats.state": "الحالة",
  "golden.more.state.waiting": "لم تُقرأ بعد",
  // what each drawing will show
  "golden.what.graph": "كيف تترابط الأجزاء",
  "golden.what.dist": "كيف تتوزع النتائج",
  "golden.what.list": "العناصر بترتيبها",
  "golden.what.spark": "كل مؤشر عبر الزمن",
  "golden.what.lanes": "تقدّم كل مسار",
  "golden.what.map": "الأماكن على خريطة",
  "golden.what.image": "الصورة وعليها التعليقات",
  "golden.what.triptych": "المرشحين جنبًا إلى جنب",
  "golden.what.matrix": "كل معيار مقابل الأدلة",
  "golden.what.curve": "المفاضلة على هيئة منحنى",
  "golden.what.flow": "أين يذهب كل عنصر",
  "golden.what.doc": "المسودة سطرًا سطرًا",
  "golden.what.people": "الأشخاص وموقف كل منهم",
  "golden.what.range": "نطاقًا وقيمته الوسطى",
  "golden.what.steps": "الخطوات وما تغيّره كل منها",
  "golden.what.timeline": "المحطات على خط زمني",
  "golden.what.gallery": "الصور للاختيار منها",
  "golden.what.check": "كل فحص وكيف جرى",
  "golden.what.gauge": "رقمًا واحدًا مقابل هدفه",
  "golden.what.code": "التغييرات ومخاطرها",
  "golden.what.question": "ما لا يزال مفتوحًا",
  // the panel that counts what did not fit
  "golden.spare.title": { zero: "لا لوحات أخرى", one: "لوحة أخرى", two: "لوحتان أخريان", few: "{n} لوحات أخرى", many: "{n} لوحة أخرى", other: "{n} لوحة أخرى" },
  "golden.spare.line": "يمكنك فتح إحداها لقراءتها بالحجم الكامل",
  "golden.spare.open": "فتح {name}",
  "golden.list.more": "+{n}",
  // a distribution's answer: where most readings fall, then what it rests on
  "golden.bins.line": {
    zero: "حيث تقع معظم القراءات",
    one: "حيث تقع القراءة الوحيدة",
    two: "حيث تقع القراءتان",
    few: "حيث تقع معظم القراءات، وعددها {n}",
    many: "حيث تقع معظم القراءات، وعددها {n}",
    other: "حيث تقع معظم القراءات، وعددها {n}",
  },
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
