// Arabic for the background service, a draft for a native speaker (ADR 0089).

import type { service as en } from "./en.service";
import type { ArEntry } from "./entry";

export const service = {
  "service.waking": "يجري إيقاظ Athena",
  "service.slow": "يستغرق هذا وقتًا أطول من المعتاد. لا تزال Athena تنتظر خدمتها في الخلفية.",
  "service.retry": "إعادة المحاولة",
  "service.reconnecting": "تجري إعادة الاتصال بـ Athena. قد يكون ما تراه قديمًا.",
  "service.renewing": "تجدّد Athena نفسها. ستعود بعد لحظات وتواصل عملها.",
  "service.why.folder": "تعذّر على Athena تجهيز مجلد بياناتها.",
  "service.why.runtime": "جزء من Athena جاء مع برنامج التثبيت مفقود أو لا يعمل. ثبّت Athena مرة أخرى، وسيبقى كل ما لديك معها.",
  "service.why.spawn": "تعذّر تشغيل خدمة Athena في الخلفية. هل أداة uv مثبتة ومضافة إلى المسار؟",
  "service.why.exited": "توقفت خدمة Athena في الخلفية عند بدء التشغيل.",
  "service.why.stopped": "توقفت خدمة Athena في الخلفية ولم تستمر بعد إعادة تشغيلها.",
  "service.why.stuck": "ربما لا تزال خدمة سابقة تعمل على مجلد البيانات هذا، لذلك لم تُشغَّل خدمة ثانية.",
  "service.lastWords": "آخر ما قالته:",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
