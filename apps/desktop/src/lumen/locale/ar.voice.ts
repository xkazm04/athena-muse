// Arabic for speaking and hearing on this computer, a draft for a native speaker (ADR 0089). Key names
// stay Latin, as they are printed on the keys.

import type { voice as en } from "./en.voice";
import type { ArEntry } from "./entry";

export const voice = {
  "voice.unread": "تعذّرت قراءة حالة الصوت الآن.",

  // the hold key's name
  "voice.key.ControlRight": "Right Ctrl",
  "voice.key.ControlLeft": "Left Ctrl",
  "voice.key.AltRight": "Right Alt",
  "voice.key.AltLeft": "Left Alt",
  "voice.key.ShiftRight": "Right Shift",
  "voice.key.ShiftLeft": "Left Shift",
  "voice.key.MetaRight": "مفتاح Windows الأيمن",
  "voice.key.MetaLeft": "مفتاح Windows الأيسر",
  "voice.key.Space": "Space",

  // the dock's microphone
  "voice.mic.label": "اضغط مطولًا للتحدث",
  "voice.mic.title": "اضغط مطولًا للتحدث، أو اضغط مطولًا على {key}. تُكتب كلماتك في خانة السؤال، ولا يُرسل شيء إلا بأمر منك.",
  "voice.mic.denied": "لم يُسمح باستخدام الميكروفون. يمكنك منح Athena الإذن من إعدادات الخصوصية في نظامك، ثم الضغط مطولًا للتحدث مجددًا.",
  "voice.mic.none": "لم يُعثر على ميكروفون. يمكنك توصيل ميكروفون، ثم الضغط مطولًا للتحدث مجددًا.",
  "voice.mic.busy": "الميكروفون مستخدم في برنامج آخر، أو تعذّر تشغيله.",
  "voice.mic.unavailable": "لا تستطيع هذه النافذة الوصول إلى ميكروفون.",
  "voice.mic.failed": "تعذّر فتح الميكروفون.",

  // hearing
  "voice.hear.off": "الاستماع متوقف. يمكنك اختيار طريقة استماع Athena إليك في خطوة الأسلوب ضمن التهيئة.",
  "voice.hear.refused": "الاستماع مرفوض في الوقت الحالي.",
  "voice.hear.absent": "الاستماع على هذا الحاسوب يحتاج أولًا إلى تنزيل {n} ميغابايت. ولا يغادر شيء هذا الحاسوب.",
  "voice.hear.absentNoSize": "لم يُنزَّل الاستماع على هذا الحاسوب بعد.",
  "voice.hear.installing": "جارٍ تنزيل الاستماع على هذا الحاسوب · {n}%",
  "voice.hear.broken": "الاستماع لا يعمل في الوقت الحالي.",
  "voice.hear.failed": "تعذّر تدوين ما قلته.",
  "voice.hear.nothing": "لم يُسمع شيء. اضغط مطولًا أثناء الكلام، وتحقق من الميكروفون.",
  "voice.hear.noWords": "سُمع صوت، لكن دون كلمات.",
  "voice.hear.tooShort": "واصل الضغط طوال الكلام، ثم ارفع إصبعك عند الانتهاء.",
  "voice.hear.opening": "جارٍ فتح الميكروفون",
  "voice.hear.listening": "جارٍ الاستماع",
  "voice.hear.seconds": "{n} ث",
  "voice.hear.letGo": "ارفع إصبعك للتدوين · Esc للإلغاء",
  "voice.hear.writing": "جارٍ تدوين ما قلته",
  "voice.hear.download": "تنزيل {n} ميغابايت",
  "voice.hear.cancelDownload": "إلغاء التنزيل",
  "voice.hear.choose": "اختيار طريقة استماعها إليك",
  "voice.hear.dismiss": "إغلاق",
  "voice.goes": "يصل إلى Athena بعد لحظة · Esc يبقيه هنا",
  "voice.goes.keep": "أبقه هنا",
  "voice.hear.meter": "مستوى الميكروفون",

  // ChatGPT's voice
  "voice.chatgpt.connecting": "جارٍ الاتصال بـ ChatGPT · يمكنك التحدث عند ظهور «جارٍ الاستماع»",
  "voice.chatgpt.tooSoon": "رفعت إصبعك قبل أن يبدأ ChatGPT الاستماع، فلم يُرسل شيء. واصل الضغط حتى تظهر «جارٍ الاستماع».",
  "voice.chatgpt.ended": "توقف صوت ChatGPT.",
  "voice.chatgpt.noAnswer": "لم يُجب صوت ChatGPT في الوقت المناسب.",
  "voice.chatgpt.off": "المحادثة الصوتية متوقفة، فلا يذهب شيء إلى ChatGPT. يمكنك تشغيلها للتحدث عبر اشتراكك في ChatGPT.",
  "voice.talk.label": "المحادثة الصوتية",
  "voice.talk.on": "مشغّلة · ChatGPT",
  "voice.talk.off": "متوقفة",
  "voice.talk.turnOn": "تشغيل المحادثة الصوتية",
  "voice.talk.turnOff": "إيقاف المحادثة الصوتية",
  "voice.talk.cost": "ضمن اشتراكك في ChatGPT: لا تكلفة إضافية، لكن المحادثة تُحتسب من استخدام الصوت في اشتراكك، ويذهب صوتك وكلماتها إلى OpenAI ما دامت مشغّلة.",
  "voice.talk.notNow": "ليس الآن",

  // her words read out
  "voice.read.reading": "جارٍ القراءة بصوت مسموع",
  "voice.read.making": "جارٍ التحضير للقراءة",
  "voice.read.stop": "إيقاف القراءة",
  "voice.read.replay": "إعادة القراءة",
  "voice.read.heldBack": "جزء على الشاشة فقط",
  "voice.read.heldBack.title": "الاقتباسات والمسودات والشيفرات والعناوين، وكل ما يشبه مفتاحًا سريًا، لا تُقرأ بصوت مسموع أبدًا.",
  "voice.read.spoken": "قيل باختصار",
  "voice.read.spoken.title": "ما قالته بصوت مسموع، أقصر من نصها: {line}",
  "voice.read.notRead": "لم يُقرأ بصوت مسموع",
  "voice.read.failed": "تعذّرت قراءة كلماتها بصوت مسموع.",
  "voice.read.cannotPlay": "تعذّر على هذه النافذة تشغيل الصوت.",
  "voice.read.inexact": "لم يقل صوت ChatGPT هذا السطر كما كُتب، لذا توقف. يمكنك قراءته على الشاشة.",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
