// The versions of the pages, in Arabic. A draft for a native speaker to review.

import type { proto as en } from "./en.proto";
import type { ArEntry } from "./entry";

export const proto = {
  "proto.pick": "نسخ هذه الصفحة",
  "proto.now": "الحالية",
  "proto.projects.one": "مسارات",
  "proto.projects.two": "أغلفة",
  "proto.projects.three": "سماء",
  "proto.book.one": "يوميات",
  "proto.book.two": "صورتها",
  "proto.book.three": "نهر",
  "proto.devices.one": "على الخط",
  "proto.devices.two": "بطاقات",
  "proto.devices.three": "مرسومة",
  "proto.monitoring.one": "أوعية",
  "proto.monitoring.two": "مسارات زمنية",
  "proto.monitoring.three": "لوحة",
  "proto.settings.one": "اسأل",
  "proto.settings.two": "غرف",
  "proto.settings.three": "بالكلمات",
} as const satisfies Partial<Record<keyof typeof en, ArEntry>>;
