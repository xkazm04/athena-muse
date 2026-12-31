// Arabic for the notices (en.notices.ts). A draft for a native speaker to review (ADR 0089).

import type { notices as en } from "./en.notices";
import type { ArEntry } from "./entry";

export const notices = {
  "notices.name": "الإشعارات",
  "notices.waits": {
    zero: "لا إشعارات تنتظر",
    one: "إشعار واحد ينتظر",
    two: "إشعاران ينتظران",
    few: "{n} إشعارات تنتظر",
    many: "{n} إشعارًا ينتظر",
    other: "{n} إشعار ينتظر",
  },
  "notices.none": "لا شيء ينتظرك.",
  "notices.more": { zero: "لا مزيد", one: "واحد آخر", two: "اثنان آخران", few: "{n} أخرى", many: "{n} آخر", other: "{n} آخر" },
  "notices.away": "إخفاء",
  "notices.away.all": "إخفاء الكل",
  "notices.aside": "ضعه جانبًا الآن",
  "notices.see": "اعرضه",
  "notices.read": "اقرأه",
  "notices.project": "افتح المشروع",
  "notices.sign": {
    zero: "لا شيء ينتظر توقيعك.",
    one: "شيء واحد ينتظر توقيعك.",
    two: "شيئان ينتظران توقيعك.",
    few: "{n} أشياء تنتظر توقيعك.",
    many: "{n} شيئًا ينتظر توقيعك.",
    other: "{n} شيء ينتظر توقيعك.",
  },
} as const satisfies Record<keyof typeof en, ArEntry>;
