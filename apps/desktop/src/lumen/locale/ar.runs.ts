// Arabic for agent runs: the merge card and the runs row on the costs page: a draft in Modern Standard
// Arabic for a native speaker to review (ADR 0089). A key left out reads the English;
// `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { runs as en } from "./en.runs";
import type { ArEntry } from "./entry";

export const runs = {
  "runs.surface": "تشغيل وكيل",
  "runs.card.goal": "الهدف",
  "runs.card.into": "إلى",
  "runs.card.branch": "الفرع",
  "runs.card.agent": "الوكيل",
  "runs.card.under": "مبني على",
  "runs.card.changed": "ما تغيّر",
  "runs.card.files": {
    zero: "{n} ملف، أسطر مضافة: {added}، أسطر محذوفة: {removed}",
    one: "ملف واحد، أسطر مضافة: {added}، أسطر محذوفة: {removed}",
    two: "ملفان، أسطر مضافة: {added}، أسطر محذوفة: {removed}",
    few: "{n} ملفات، أسطر مضافة: {added}، أسطر محذوفة: {removed}",
    many: "{n} ملفًا، أسطر مضافة: {added}، أسطر محذوفة: {removed}",
    other: "{n} ملف، أسطر مضافة: {added}، أسطر محذوفة: {removed}",
  },
  "runs.card.paths": "الملفات",
  "runs.card.check": "الفحص",
  "runs.card.passed": "نجح: {command}",
  "runs.card.failed": "لم ينجح: {command}",
  "runs.card.noTest": "لم يجرِ أي اختبار: {command}",
  "runs.card.said": "يقول الوكيل",
  "runs.card.unsandboxed": "عمل الوكيل دون بيئة معزولة، باسمك: كان يمكنه أن يفعل على هذا الحاسوب كل ما تستطيع فعله، ومنه الموافقة على هذا الدمج.",
  "runs.card.unchecked": "ليس في هذا المشروع فحوص، فلم يختبر التغييرَ شيء.",
  "runs.card.untested": "لم تُجرِ الفحوص أي اختبار، فلم يختبر التغييرَ شيء.",
  "runs.card.testsGone": "حذف ملفات اختبار: {names}",
  "runs.card.unread": "لم تقرأ Athena التغيير. انظر في الفرع قبل أن توقّع.",
  "runs.card.clean": "لا يُدمج إلا إذا خلا مجلدك من تغييرات غير مُودَعة. ولا يُدفع شيء.",
  "runs.card.action": "اضغط مطولًا للدمج",
  "runs.card.working": "وُقّع. تفحصه Athena وتدمجه الآن. يمكنك إغلاق هذه النافذة: يظهر سير ذلك في تشغيل المشروع، ومنه يمكن إيقافه.",
  "runs.card.moved": "إن كان في {branch} ما لم يبدأ منه هذا التشغيل، فالتوقيع يشغّل أولًا أوامر الإعداد والفحوص على نتيجة الدمج. قد يستغرق ذلك دقائق، ويظهر ذلك في تشغيل المشروع ومنه يمكن إيقافه.",
  "runs.card.takenOff": "بُني على عمل رُفض أو سُحب بعد ذلك، وهو الآن قائم من دونه: {names}",
  "runs.card.above": "بُني على هذا وينتظر أيضًا: {names}. إن رفضته أُخرج عمله من تحت ما بُني عليه، وينتهي ما لا يقوم من دونه.",
  "runs.card.checked.before": "جرت الفحوص قبل ذلك، فالتوقيع يشغّل أوامر الإعداد والفحوص أولًا. قد يستغرق ذلك دقائق، ويظهر ذلك في تشغيل المشروع ومنه يمكن إيقافه.",
  "runs.card.restored": "أثناء التشغيل غيّر شيءٌ إعدادات مستودعك أو ملفاته، فأعادتها Athena كما كانت: {names}",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
