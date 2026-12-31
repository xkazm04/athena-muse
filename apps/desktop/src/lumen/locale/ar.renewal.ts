// Arabic for Athena renewing herself (en.renewal.ts). A draft for a native speaker to review (ADR 0089).

import type { renewal as en } from "./en.renewal";
import type { ArEntry } from "./entry";

export const renewal = {
  "renewal.title": "تجدّد Athena نفسها",
  "renewal.hint": "تُجرَّب نسخة أحدث من Athena، ثم تبدأ حين يمكن للعمل أن يتوقف قليلًا.",

  "renewal.is.cannot": "غير ممكن كما تعمل الآن",
  "renewal.is.current": "أحدث إصدار يعمل",
  "renewal.is.trying": "تُجرَّب نسخة أحدث",
  "renewal.is.waiting": "نسخة أحدث جاهزة",
  "renewal.is.switching": "تبدأ من جديد",
  "renewal.is.held": "هناك ما يعيقه",
  "renewal.is.failed": "لم تنجح الأخيرة",

  "renewal.how": "تعمل من مجلدها، فتبحث عن الإصدارات الأحدث من تلقاء نفسها. وتجرّب كل إصدار على حدة أولًا، على نسخة من بياناتك. وتنتظر انتهاء العمل أو توقفه مؤقتًا، ثم تواصله. وإن لم تنجح النسخة الأحدث، تعود إلى النسخة السابقة.",

  "renewal.from": "تأتي الإصدارات الجديدة من {origin}.",
  "renewal.says.current": "لا يوجد أحدث منها.",
  "renewal.says.trying": "تجرّب الإصدار {version} على حدة، على نسخة من بياناتك. وتبقى هذه تعمل في أثناء ذلك.",
  "renewal.says.trying.some": "تجرّب نسخة أحدث على حدة، على نسخة من بياناتك. وتبقى هذه تعمل في أثناء ذلك.",
  "renewal.says.switching": "تتوقف الآن وتبدأ من جديد، ثم تواصل عملها.",
  "renewal.says.held": "هناك ما يعيق ذلك. ستنظر مرة أخرى من تلقاء نفسها.",
  "renewal.says.failed": "لم ينجح الإصدار {version}، فتعمل النسخة السابقة. لن يُجرَّب ذلك الإصدار مرة أخرى، بل الذي يليه.",
  "renewal.says.failed.some": "لم تنجح النسخة الأحدث، فتعمل النسخة السابقة. لن تُجرَّب تلك مرة أخرى، بل التي تليها.",
  "renewal.runs": "يعمل الإصدار {version}.",
  "renewal.runs.since": "يعمل الإصدار {version} منذ {when}.",
  "renewal.was": "وقبله: {version}.",
  "renewal.starts": "تبدأ مع Windows، بعد دقيقة من تسجيل دخولك. وما دام لم يسجّل أحد الدخول فهي لا تعمل.",
  "renewal.newer": {
    zero: "الإصدار {version} أحدث:",
    one: "الإصدار {version} أحدث، بتغيير واحد:",
    two: "الإصدار {version} أحدث، بتغييرين:",
    few: "الإصدار {version} أحدث، بفارق {n} تغييرات:",
    many: "الإصدار {version} أحدث، بفارق {n} تغييرًا:",
    other: "الإصدار {version} أحدث، بفارق {n} تغيير:",
  },
  "renewal.newer.some": "الإصدار {version} أحدث.",
  "renewal.what": "ما الجديد فيه، بكلمات من صنعه",
  "renewal.more": { zero: "ولا شيء غيرها", one: "وواحد آخر", two: "واثنان آخران", few: "و{n} أخرى", many: "و{n} أخرى", other: "و{n} أخرى" },
  "renewal.looked": "آخر بحث: {when}.",
  "renewal.now": "ابحث الآن",
  "renewal.about": "النسخة التي تعمل من مجلدها تجدّد نفسها. وتسأل العنوان الذي جُلبت منه، ولا يحمل ذلك السؤال شيئًا يخصك أيضًا. أما النسخة المثبّتة فلا تفعل ذلك أبدًا: أنت تنزّل الأحدث.",
  "renewal.reading": "جارٍ قراءة حاله…",

  "renewal.ready": "نسخة أحدث من Athena جاهزة. ستبدأ من جديد عندما ينتهي هذا العمل، ثم تواصله.",
  "renewal.ready.until": "نسخة أحدث من Athena جاهزة. ستبدأ من جديد عندما ينتهي هذا العمل، أو في {time}، ثم تواصله.",
  "renewal.done": "جدّدت Athena نفسها",
  "renewal.open": "افتحه في الإعدادات",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
