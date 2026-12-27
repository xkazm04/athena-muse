// Arabic for her forms: a draft for a native speaker to review (ADR 0089).

import type { ArEntry } from "./entry";

export const meeting = {
  "meet.form.flock": "السرب",
  "meet.form.breath": "النَّفَس",
  "meet.form.narrator": "الراوية",
  "meet.form.stone": "الحجر",
  "meet.form.starlight": "ضوء النجوم",
  "meet.form.sky": "السماء",
  "meet.form.glass": "الزجاج",
  "meet.form.eclipse": "الكسوف",
  "meet.form.frost": "الصقيع",
  "meet.form.ink": "الحبر",
  "meet.form.first": "Athena الأولى",
} as const satisfies Record<string, ArEntry>;
