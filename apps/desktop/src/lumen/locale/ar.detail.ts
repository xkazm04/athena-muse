// Arabic for the layer under a checklist line: a draft in Modern Standard Arabic for a native speaker to
// review (ADR 0089). A key left out reads the English; `node apps/desktop/scripts/locale-missing.mjs` lists them.

import type { detail as en } from "./en.detail";
import type { ArEntry } from "./entry";

export const detail = {
  "detail.cost.assumed": "تقدير من Athena",
  "detail.total": "المجموع",
  "detail.total.label": "المجموع {sum}",
  "detail.total.assumed": "المجموع {sum}، تقديري",
  "detail.total.title": "مجموع تكاليف البنود، وبعضها تقدير من Athena",
  "detail.total.apart": {
    zero: "لا بنود بعملة أخرى",
    one: "بند واحد بعملة أخرى، لم يُحتسب",
    two: "بندان بعملة أخرى، لم يُحتسبا",
    few: "{n} بنود بعملات أخرى، لم تُحتسب",
    many: "{n} بندًا بعملات أخرى، لم تُحتسب",
    other: "{n} بند بعملات أخرى، لم تُحتسب",
  },
} satisfies Partial<Record<keyof typeof en, ArEntry>>;
