// Arabic for what is typed under a page, and what is taken away from it: a draft in Modern
// Standard Arabic for a native speaker to review (ADR 0089). A key left out reads the English.

import type { say as en } from "./en.say";
import type { ArEntry } from "./entry";

export const say = {
  "say.way": "كيف تغيّر Athena هذه الصفحة",
  "say.way.do.says": "من الآن أغيّر هذه الصفحة فورًا، والتراجع يعيدها.",
  "say.way.ask.says": "من الآن أعرض عليك أولًا، ولا يتغير شيء حتى تأخذه.",
} satisfies Partial<Record<keyof typeof en, ArEntry>>;
