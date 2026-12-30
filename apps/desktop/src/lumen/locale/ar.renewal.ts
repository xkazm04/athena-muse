// Arabic for Athena renewing herself (en.renewal.ts). A draft for a native speaker to review (ADR 0089).

import type { renewal as en } from "./en.renewal";
import type { ArEntry } from "./entry";

export const renewal = {
  "renewal.title": "تجدّد Athena نفسها",
  "renewal.hint": "تُجرَّب نسخة أحدث من Athena، ثم تبدأ حين يمكن للعمل أن يتوقف قليلًا.",

  "renewal.is.off": "متوقف",
  "renewal.is.cannot": "غير ممكن لهذه النسخة",
  "renewal.is.current": "مفعّل، وأحدث إصدار يعمل",
  "renewal.is.trying": "تُجرَّب نسخة أحدث",
  "renewal.is.waiting": "نسخة أحدث جاهزة",
  "renewal.is.switching": "تبدأ من جديد",
  "renewal.is.held": "مفعّل، وهناك ما يعيقه",
  "renewal.is.failed": "مفعّل، ولم تنجح الأخيرة",

  "renewal.off.look": "تبحث عن نسخة أحدث من نفسها في العنوان الذي جُلبت منه.",
  "renewal.off.try": "تجرّبها على حدة أولًا، على نسخة من بياناتك.",
  "renewal.off.wait": "تنتظر انتهاء العمل أو توقفه مؤقتًا، ثم تبدأ من جديد وتواصله.",
  "renewal.off.starts": "تبدأ مع Windows أيضًا: مخفية في شريط النظام، بعد دقيقة من تسجيل دخولك.",
  "renewal.off.back": "إن لم تنجح النسخة الأحدث، تعود إلى النسخة السابقة.",
  "renewal.off.lets": "موافقتك تسمح لشيفرة من هذا العنوان بأن تعمل على هذا الحاسوب، باسمك، دون سؤال في كل مرة:",
  "renewal.off.noOrigin": "العنوان الذي جُلبت منه غير معروف، فلا شيء توافق عليه.",
  "renewal.hold": "اضغط مطوّلًا للسماح لها",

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
  "renewal.stop": "إيقاف تجديد نفسها",
  "renewal.about": "النسخة التي تجدّد نفسها تسأل العنوان الذي جُلبت منه، ولا يحمل ذلك السؤال شيئًا يخصك أيضًا.",
  "renewal.reading": "جارٍ قراءة ما إذا كانت تجدّد نفسها…",

  "renewal.ready": "نسخة أحدث من Athena جاهزة. ستبدأ من جديد عندما ينتهي هذا العمل، ثم تواصله.",
  "renewal.ready.until": "نسخة أحدث من Athena جاهزة. ستبدأ من جديد عندما ينتهي هذا العمل، أو في {time}، ثم تواصله.",
  "renewal.ready.short": "نسخة أحدث من Athena جاهزة",
  "renewal.ready.short.until": "تبدأ نسخة أحدث من Athena قبل {time}",
  "renewal.done": "جدّدت Athena نفسها",
  "renewal.open": "افتحه في الإعدادات",
  "renewal.away": "أخفِ هذا السطر",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
