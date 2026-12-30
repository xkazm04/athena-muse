// Arabic for what the daemon says of the Athenas beside the fourteen (`src/athena/codes/athenas.py`, ADR 0192):
// a draft in Modern Standard Arabic for a native speaker to review (ADR 0089). `ar.codes.ts` takes it in; the
// English is generated into `en.codes.ts`.

import type { codes as en } from "./en.codes";
import type { ArEntry } from "./entry";

type Said = Extract<keyof typeof en, `codes.athenas.${string}`>;

export const athenasaid = {
  // a file that was not taken: the file itself
  "codes.athenas.refused.nothing": "هذا الملف ليس Athena.",
  "codes.athenas.refused.damaged": "هذا الملف تالف أو ناقص. يلزم طلبه من جديد.",
  "codes.athenas.refused.hidden": "في هذا الملف شيء مخفي إلى جانب Athena، لذلك لم يُفتح.",
  "codes.athenas.refused.locked": "هذا الملف مقفل بكلمة مرور. يلزم طلب ملف بلا كلمة مرور.",
  "codes.athenas.refused.packing": "هذا الملف مضغوط بطريقة لا تفتحها Athena. يلزم طلب الملف كما تحفظه Athena.",
  "codes.athenas.refused.stranger": "في هذا الملف شيء لا ينتمي إلى Athena.",
  "codes.athenas.refused.twice": "في هذا الملف الشيء نفسه مرتين.",
  "codes.athenas.refused.link": "يشير هذا الملف إلى شيء خارجه، لذلك لم يُفتح.",
  "codes.athenas.refused.folder": "في هذا الملف مجلدات، ولا مجلدات في Athena التي يشاركها أحد.",
  "codes.athenas.refused.many": "في هذا الملف أجزاء أكثر مما يمكن أن يكون في Athena.",
  "codes.athenas.refused.big": "هذا الملف أكبر من الحد المسموح لكل Athena، وهو {most} MB.",
  "codes.athenas.refused.swells": "كان هذا الملف سيكبر كثيرًا جدًا عند فتحه، لذلك تُرك مغلقًا.",
  "codes.athenas.refused.two_tales": "يذكر هذا الملف أمرين مختلفين عمّا في داخله.",
  // what it says about her
  "codes.athenas.refused.no_card": "لا يذكر هذا الملف من تكون.",
  "codes.athenas.refused.no_picture": "لا صورة لها في هذا الملف.",
  "codes.athenas.refused.unread": "تتعذر قراءة ما يذكره هذا الملف عنها.",
  "codes.athenas.refused.newer": "صُنعت لإصدار آخر من التطبيق. يلزم تحديث التطبيق ثم فتحها من جديد.",
  "codes.athenas.refused.unknown": "يذكر هذا الملف عنها شيئًا لا يعرفه هذا التطبيق بعد.",
  "codes.athenas.refused.missing": "ينقص هذا الملف شيء يجب ذكره عنها.",
  "codes.athenas.refused.id": "الرقم الذي يميّزها عن غيرها ليس من أرقام Athena.",
  "codes.athenas.refused.text": "يجب أن يكون اسمها وكلماتها نصًا، وهي هنا ليست كذلك.",
  "codes.athenas.refused.nameless": "لا اسم لها.",
  "codes.athenas.refused.licence": "ما يُسمح للآخرين أن يفعلوه بها غير مذكور بطريقة يقرأها التطبيق.",
  "codes.athenas.refused.number": "أحد الأرقام المذكورة عنها ليس رقمًا.",
  "codes.athenas.refused.outside": "شيء من وجهها أو من قلبها يقع خارج صورتها.",
  "codes.athenas.refused.face": "عيناها وفمها وذقنها ليست في مواضعها من الوجه.",
  "codes.athenas.refused.hues": "ألوان ضوئها ليست ثلاثة ألوان.",
  "codes.athenas.refused.matter": "هي مصنوعة من مادة ليست في هذا التطبيق بعد.",
  "codes.athenas.refused.two_matters": "يذكر هذا الملف أمرين مختلفين عمّا صُنعت منه.",
  "codes.athenas.refused.made": "طريقة صنعها ليست مما يعرفه هذا التطبيق بعد.",
  // her picture
  "codes.athenas.refused.picture": "صورتها ليست مما يستطيع التطبيق عرضه.",
  "codes.athenas.refused.picture_moves": "صورتها تتحرك، ويجب أن تكون ثابتة.",
  "codes.athenas.refused.picture_more": "في صورتها أكثر من صورة، لذلك لم تُقبل.",
  "codes.athenas.refused.picture_size": "يجب أن يكون كل ضلع من صورتها بين {least} و{most} نقطة.",
  "codes.athenas.refused.picture_wide": "عرض صورتها أكبر من ارتفاعها.",
  "codes.athenas.refused.picture_other": "مقاس صورتها ليس كما يذكر هذا الملف.",
  // who may bring a program
  "codes.athenas.refused.code": "معها برنامج خاص بها، ولم يوقّع عليها أحد ممن يحق لهم ذلك.",
  "codes.athenas.refused.code_name": "أسماء أجزاء برنامجها ليست كما يحتاجها التطبيق.",
  "codes.athenas.refused.code_parts": "أجزاء برنامجها ليست الأجزاء التي يذكرها هذا الملف.",
  "codes.athenas.refused.signer": "هي موقَّعة، لكن ليس من صانعي التطبيق.",
  "codes.athenas.refused.signature": "توقيعها لا يطابق ما في هذا الملف، لذلك لم تُقبل.",
  // one that could be taken, but not now or not here
  "codes.athenas.yours": "صُنعت Athena هذه هنا على يدك، وفي هذا الملف نسخة أخرى منها. لأخذ هذه يلزم أولًا إزالة نسختك.",
  "codes.athenas.signed_here": "الموجودة هنا موقَّعة وهذه غير موقَّعة، لذلك تبقى كما هي.",
  "codes.athenas.withdrawn": "سُحبت من الكتالوج، ولا يمكن إضافتها بعد الآن.",
  "codes.athenas.nowhere": "لا تحفظ Athena شيئًا على هذا الحاسوب الآن، لذلك لا مكان لأخرى.",
  "codes.athenas.not_kept": "تعذّر حفظها. يلزم التأكد من أن القرص غير ممتلئ ثم المحاولة من جديد.",
  "codes.athenas.offer_gone": "مضى على ذلك وقت طويل. يلزم فتحها من جديد.",
  // on this computer
  "codes.athenas.none": "Athena هذه ليست على هذا الحاسوب.",
  "codes.athenas.no_file": "ليس لديها شيء بهذا الاسم.",
  "codes.athenas.built_in": "Athena هذه تأتي مع التطبيق وتبقى معه.",
  "codes.athenas.not_removed": "تعذّرت إزالتها الآن. يمكن المحاولة من جديد.",
  "codes.athenas.not_back": "تعذّر إرجاعها الآن. يمكن المحاولة من جديد.",
  "codes.athenas.not_restored": "لا يمكن إرجاعها بعد الآن.",
  "codes.athenas.film.picture": "هذه ليست صورة متحركة لها كما يحتاجها الصف.",
  "codes.athenas.film.big": "صورتها المتحركة أكبر من {most} MB.",
  "codes.athenas.film.light": "الضوء إما الليل أو الغسق أو النهار.",
  // why one cannot be shown
  "codes.athenas.broken.changed": "ملفاتها على هذا الحاسوب لم تعد كما وصلت. يلزم الحصول عليها من جديد.",
  "codes.athenas.broken.unread": "تتعذر قراءة ملفاتها الآن.",
  "codes.athenas.broken.signer": "لم يعد التطبيق يثق بتوقيعها.",
  "codes.athenas.broken.withdrawn": "سُحبت من الكتالوج، ولم يعد برنامجها يعمل.",
  // the catalogue
  "codes.athenas.catalogue.none": "ليست في الكتالوج.",
  "codes.athenas.catalogue.unreachable": "يتعذر الوصول إلى الكتالوج الآن.",
  "codes.athenas.catalogue.damaged": "ما أرسله الكتالوج لا يمكن الوثوق به، لذلك لم يُستخدم.",
  "codes.athenas.catalogue.older": "أرسل الكتالوج قائمة أقدم من الموجودة هنا، لذلك لم تُستخدم.",
  "codes.athenas.catalogue.fetch": "تعذّر جلبها. يلزم التحقق من الاتصال ثم المحاولة من جديد.",
  "codes.athenas.catalogue.differs": "ما وصل ليس ما يعد به الكتالوج، لذلك لم يُقبل.",
} as const satisfies Record<Said, ArEntry>;
