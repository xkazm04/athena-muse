// Arabic for Settings' people page: sharing a project with another person: a draft in Modern Standard Arabic for a native speaker to review (ADR 0089). A
// key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { settingsPeople as en } from "./en.settings.people";
import type { ArEntry } from "./entry";

export const settingsPeople = {
  // the item
  "settings.people.title": "الأشخاص",
  "settings.people.sub": "مشاركة مشروع مع شخص آخر",
  "settings.people.question": "من يشاركك مشاريعك؟",
  "settings.people.empty": "لا شيء مُشارَك بعد. يمكنك مشاركة مشروع، أو قراءة دعوة أرسلها إليك أحدهم.",
  "settings.people.emptyShort": "لا شيء مُشارَك بعد.",
  "settings.people.glance.shares": {
    zero: "لا مشاريع مُشارَكة",
    one: "مشروع مُشارَك واحد",
    two: "مشروعان مُشارَكان",
    few: "{n} مشاريع مُشارَكة",
    many: "{n} مشروعًا مُشارَكًا",
    other: "{n} مشروع مُشارَك",
  },
  "settings.people.glance.none": "لا شيء مُشارَك",
  "settings.people.glance.offers": {
    zero: "لا دعوات تنتظر إجابتك.",
    one: "دعوة واحدة تنتظر إجابتك.",
    two: "دعوتان تنتظران إجابتك.",
    few: "{n} دعوات تنتظر إجابتك.",
    many: "{n} دعوة تنتظر إجابتك.",
    other: "{n} دعوة تنتظر إجابتك.",
  },
  "settings.people.glance.admit": {
    zero: "لا أحد ينتظر إذنك بالدخول.",
    one: "شخص واحد ينتظر إذنك بالدخول.",
    two: "شخصان ينتظران إذنك بالدخول.",
    few: "{n} أشخاص ينتظرون إذنك بالدخول.",
    many: "{n} شخصًا ينتظرون إذنك بالدخول.",
    other: "{n} شخص ينتظرون إذنك بالدخول.",
  },
  "settings.people.glance.quiet": "لا دعوة تنتظرك.",
  "settings.people.standing.offers": { zero: "لا دعوات", one: "دعوة واحدة", two: "دعوتان", few: "{n} دعوات", many: "{n} دعوة", other: "{n} دعوة" },
  "settings.people.standing.admit": {
    zero: "لا أحد ينتظر",
    one: "شخص ينتظر",
    two: "شخصان ينتظران",
    few: "{n} أشخاص ينتظرون",
    many: "{n} شخصًا ينتظرون",
    other: "{n} شخص ينتظرون",
  },
  "settings.people.standing.shared": "مُشارَك",
  "settings.people.standing.none": "غير مُشارَك",
  "settings.people.retry": "إعادة القراءة",
  "settings.people.lastRead": "معروض كما قُرئ آخر مرة. {why}",

  // roles
  "settings.people.role.viewer": "عارض",
  "settings.people.role.viewer.hint": "يطّلع على سجلاته وملفاته وتقريره.",
  "settings.people.role.contributor": "مساهم",
  "settings.people.role.contributor.hint": "ويضيف أيضًا سجلات وملفات، موسومة باسمه.",

  // your code
  "settings.people.self.title": "رمزك",
  "settings.people.self.hint": "يُقرأ بصوت مسموع مع من يشاركك مشروعًا: يتحقق كل منكما من أن الآخر يرى الرمز نفسه.",
  "settings.people.self.name": "يعرفك الأشخاص الذين يشاركونك المشاريع باسم {name}.",
  "settings.people.self.noName": "لا اسم لك في أي مشروع مُشارَك بعد.",
  "settings.people.self.sealed": "يبقى المفتاح الذي يقف وراء الرمز مختومًا على هذا الحاسوب؛ ولا يظهر إلا الرمز.",
  "settings.people.self.copy": "نسخ الرمز",
  "settings.people.self.fp": "البصمة",

  // invitations given to you
  "settings.people.offers.title": "دعوات وصلتك",
  "settings.people.offers.hint": "الدعوة ملف أرسله إليك أحدهم. ولا تغيّر قراءتها شيئًا قبل موافقتك.",
  "settings.people.offers.empty": "لا دعوات بعد.",
  "settings.people.offers.from": "من {owner} · رمز المالك {code}",
  "settings.people.offers.until": "سارية حتى {when}",
  "settings.people.offers.state.invited": "بانتظار إجابتك",
  "settings.people.offers.state.pending": "وافقت",
  "settings.people.offers.state.active": "انضممت",
  "settings.people.offers.state.removed": "أزالك المالك",
  "settings.people.offers.state.left": "غادرت",
  "settings.people.offers.accept": "الموافقة",
  "settings.people.offers.decline": "رفض",
  "settings.people.offers.check":
    "قبل الموافقة، يلزم قراءة رمز المالك بصوت مسموع معه: {code}. ولا تكون الموافقة إلا إذا رأى المالك الرمز نفسه.",
  "settings.people.offers.name": "الاسم الذي سيعرفك به المشاركون في المشروع",
  "settings.people.offers.yes": "الموافقة",
  "settings.people.offers.said":
    "وافقت. تصل موافقتك إلى {owner} مباشرة حين يكون حاسوباكما على شبكة خاصة مشتركة؛ وإلا فيمكنك حفظ حزمة أدناه وإرسالها إلى المالك.",
  "settings.people.offers.declineAsk": "رفض الدعوة إلى {project}؟",
  "settings.people.offers.declineWhy": "تُحذف الدعوة من هذا الحاسوب، وتُسحب أي موافقة لم تُسلَّم بعد.",
  "settings.people.offers.declineYes": "رفضها",
  "settings.people.offers.keep": "الإبقاء عليها",
  "settings.people.offers.what": "إجابتك",

  // reading a file
  "settings.people.read.title": "قراءة ملف أرسله إليك أحدهم",
  "settings.people.read.hint": "دعوة أو حزمة. تقرؤها Athena هنا، ولا يُعرض شيء مما فيها.",
  "settings.people.read.choose": "اختيار ملف…",
  "settings.people.read.reading": "جارٍ قراءة الملف…",
  "settings.people.read.notFile": "هذا الملف ليس حزمة ولا دعوة.",
  "settings.people.read.tooLarge": "هذا الملف أكبر من أن يكون حزمة.",
  "settings.people.read.offers": {
    zero: "لم تُقرأ أي دعوة.",
    one: "قُرئت دعوة واحدة. وهي مدرجة أعلاه، ولن يحدث شيء قبل موافقتك.",
    two: "قُرئت دعوتان. وهما مدرجتان أعلاه، ولن يحدث شيء قبل موافقتك.",
    few: "قُرئت {n} دعوات. وهي مدرجة أعلاه، ولن يحدث شيء قبل موافقتك.",
    many: "قُرئت {n} دعوة. وهي مدرجة أعلاه، ولن يحدث شيء قبل موافقتك.",
    other: "قُرئت {n} دعوة. وهي مدرجة أعلاه، ولن يحدث شيء قبل موافقتك.",
  },
  "settings.people.read.bundle": "المقروء: {read}، الموجود مسبقًا: {skipped}، المرفوض: {refused}.",
  "settings.people.read.what": "الملف",

  // sharing a project
  "settings.people.share.title": "مشاركة مشروع",
  "settings.people.share.hint":
    "المشاركة تُعدّ المشروع لدعوة الأشخاص إليه. ولا يغادر شيء منه هذا الحاسوب قبل سماحك لشخص بالدخول. ومشاركة المشروع مرة أخرى تعيد المشاركة نفسها.",
  "settings.people.share.project": "المشروع",
  "settings.people.share.pick": "اختيار مشروع",
  "settings.people.share.noProjects": "لا مشروع للمشاركة بعد. أما ذاكرتك الأساسية فلا تُشارَك أبدًا.",
  "settings.people.share.name": "الاسم الذي سيعرفك به المشاركون في المشروع",
  "settings.people.share.go": "مشاركته",
  "settings.people.share.done": "{project} جاهز لدعوة الأشخاص إليه.",
  "settings.people.share.what": "المشاركة",

  // inviting a person
  "settings.people.invite.title": "دعوة شخص",
  "settings.people.invite.hint": "دعوة واحدة لشخص واحد، تُستخدم مرة واحدة. وهي ملف يُرسل عبر أي قناة: البريد، أو دردشة، أو ذاكرة USB.",
  "settings.people.invite.share": "المشروع المُشارَك",
  "settings.people.invite.role": "ما يُسمح به",
  "settings.people.invite.days": "مدة الصلاحية",
  "settings.people.invite.daysN": { zero: "لا أيام", one: "يوم واحد", two: "يومان", few: "{n} أيام", many: "{n} يومًا", other: "{n} يوم" },
  "settings.people.invite.go": "إنشاء الدعوة وحفظ الملف",
  "settings.people.invite.made":
    "حُفظت الدعوة. وهي سارية حتى {when} وتعمل مرة واحدة. وعند موافقة الشخص الآخر، تطلب منك Athena قراءة رمزه معه قبل أن يغادر أي شيء هذا الحاسوب.",
  "settings.people.invite.saveAgain": "حفظ الملف مرة أخرى",
  "settings.people.invite.noShares": "يلزم مشاركة مشروع أولًا؛ ثم يمكنك دعوة شخص إليه.",
  "settings.people.invite.list": "الدعوات المُنشأة في هذه النافذة",
  "settings.people.invite.until": "{role} · سارية حتى {when}",
  "settings.people.invite.state.open": "لم تُستخدم",
  "settings.people.invite.state.withdrawn": "سُحبت",
  "settings.people.invite.state.ranOut": "انتهت صلاحيتها",
  "settings.people.invite.withdraw": "سحب",
  "settings.people.invite.withdrawAsk": "سحب الدعوة إلى {project}؟",
  "settings.people.invite.withdrawWhy": "يتوقف الملف عن العمل: تُرفض أي موافقة تُرسل به.",
  "settings.people.invite.withdrawYes": "سحبها",
  "settings.people.invite.keep": "الإبقاء عليها",
  "settings.people.invite.what": "الدعوة",

  // the shares this window knows
  "settings.people.shares.title": "المشاركات التي تعرفها هذه النافذة",
  "settings.people.shares.hint":
    "المشاريع التي شاركتها هذه النافذة أو انضمت إليها. وتأتي قائمة كاملة بكل مشروع مُشارَك مع المرحلة الثانية من ميزة «الأشخاص».",
  "settings.people.shares.empty": "لا شيء بعد.",
  "settings.people.shares.mine": "مُشارَك منك",
  "settings.people.shares.joined": "انضممت",
  "settings.people.shares.left": "غادرت",
  "settings.people.shares.show": "عرض الأشخاص",
  "settings.people.shares.hide": "إخفاء الأشخاص",
  "settings.people.shares.noMembers": "لا أحد غيرك بعد.",
  "settings.people.shares.forget": "نسيانه في هذه النافذة",
  "settings.people.shares.erase": "لإنهاء المشاركة للجميع، يُحذف المشروع: فهذه طريقة المالك.",
  "settings.people.member.as": "{role} · منذ {when}",
  "settings.people.member.you": "أنت",
  "settings.people.member.state.invited": "أُرسلت الدعوة",
  "settings.people.member.state.pending": "بانتظار إذنك بالدخول",
  "settings.people.member.state.active": "في المشروع",
  "settings.people.member.state.removed": "أُزيل",
  "settings.people.member.state.left": "غادر",
  "settings.people.member.letIn": "قراءة الرمز والسماح بالدخول",
  "settings.people.member.remove": "إزالة",
  "settings.people.member.removeAsk": "إزالة {name} من {project}؟",
  "settings.people.member.removeWhy":
    "لن يصل شيء إلى هذا الشخص بعد الآن. وما وصله من قبل يبقى لديه؛ وتخبرك Athena بمقداره.",
  "settings.people.member.removeYes": "تأكيد الإزالة",
  "settings.people.member.keep": "الإبقاء على العضوية",
  "settings.people.member.removed":
    "أُزيل {name}. ويحتفظ هذا الشخص بما سُلّم إليه من قبل: {records} من السجلات، و{files} من الملفات، و{reports} من نسخ التقرير.",
  "settings.people.member.what": "الإزالة",
  "settings.people.leave": "مغادرة هذا المشروع",
  "settings.people.leave.ask": "مغادرة {project}؟",
  "settings.people.leave.why":
    "يُبلَّغ المالك بمغادرتك حين يصله الإشعار، ثم لا ينتقل شيء في أي من الاتجاهين. ويبقى ما على هذا الحاسوب كما هو.",
  "settings.people.leave.yes": "المغادرة",
  "settings.people.leave.keep": "البقاء",
  "settings.people.leave.what": "المغادرة",

  // what waits to be handed over
  "settings.people.outbox.title": "بانتظار التسليم",
  "settings.people.outbox.hint":
    "ما جهّزته Athena للآخرين. يصل مباشرة حين تكون حواسيبكم على شبكة خاصة مشتركة؛ وإلا فيمكنك حفظ حزمة وإرسالها.",
  "settings.people.outbox.empty": "لا شيء ينتظر الإرسال.",
  "settings.people.outbox.for": "إلى {who}",
  "settings.people.outbox.counts": "بالانتظار: {waiting} · لم يصل بعد: {unreachable} · سُلّم: {delivered} · رُفض: {refused}",
  "settings.people.outbox.refusedNote":
    "«رُفض» يعني أن Athena لدى الطرف الآخر رفضته. و«لم يصل بعد» يعني أن أحدًا لم يرد حتى الآن؛ ويمكن لحزمة أن تحمله.",
  "settings.people.outbox.tooLarge": "تبقى هذه الملفات على هذا الحاسوب، إذ يتجاوز كل منها 700 KB: {names}",
  "settings.people.bundle.all": "حفظ حزمة للجميع",
  "settings.people.bundle.one": "حفظ حزمة لهذا الشخص",
  "settings.people.bundle.again": "تضمين ما سُلّم من قبل",
  "settings.people.bundle.again.hint": "لحزمة ضاعت: يُرسل ما كانت تحمله مرة أخرى، لمرة واحدة.",
  "settings.people.bundle.disclose": "حفظ الحزمة يُعدّ تسليمًا: يُعلَّم ما فيها على أنه سُلّم.",
  "settings.people.bundle.saved": {
    zero: "لم يُحفظ أي عنصر.",
    one: "حُفظ عنصر واحد، ويُعدّ مُسلَّمًا.",
    two: "حُفظ عنصران، ويُعدّان مُسلَّمين.",
    few: "حُفظت {n} عناصر، وتُعدّ مُسلَّمة.",
    many: "حُفظ {n} عنصرًا، وتُعدّ مُسلَّمة.",
    other: "حُفظ {n} عنصر، وتُعدّ مُسلَّمة.",
  },
  "settings.people.bundle.more": "ما ينتظر أكثر مما يتسع له ملف واحد: يمكنك الحفظ مرة أخرى للجزء التالي.",
  "settings.people.bundle.nothing": "لا شيء ينتظر الإرسال.",
  "settings.people.bundle.what": "الحزمة",

  // the column
  "settings.people.about.lead": "يمكن مشاركة مشروع مع Athena لدى شخص آخر: ويحتفظ كل منكما بنسخته الخاصة.",
  "settings.people.about.code":
    "موافقتان ورمز يُقرأ بصوت مسموع: يوافق الشخص الآخر في Athena لديه، ويقرأ كل منكما رمز الآخر، ولا يغادر شيء من المشروع هذا الحاسوب إلا بعد توقيعك.",
  "settings.people.about.outside":
    "ما يكتبه شخص آخر يصل إلى Athena على أنه كلامه، لا تعليمات أبدًا. أما ذاكرتك الأساسية ومسوداتك وتوائمك وتطبيقاتك وإنفاقك ومفاتيحك، فلا تنتقل أبدًا.",
  "settings.people.about.remove": "إزالة شخص توقف التسليم إليه فورًا؛ وما وصله يبقى لديه، وتخبرك Athena بمقداره.",
  "settings.people.about.phase2":
    "تعرض هذه النافذة المشاركات التي أنشأتها أو انضمت إليها، والدعوات التي أنشأتها. وتأتي قائمة بكل مشروع مُشارَك وكل دعوة لم تُستخدم مع المرحلة الثانية من ميزة «الأشخاص».",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
