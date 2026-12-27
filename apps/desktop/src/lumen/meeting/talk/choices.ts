// What can be chosen in each step, by the words that stand on the page. A sentence may name a thing of a step
// that is not open ("use Claude, keep it short, and make it dark"); then it is understood from here.

import { getLocale, t, type Locale } from "../../locale/t";
import { ALL_FORMS, FORMS } from "../forms";
import type { StepId } from "../kept";
import type { Choice } from "../understand";
import { VOICES } from "../voices";
import { mannerWords } from "./her";

export type StepChoices = Partial<Record<StepId, readonly Choice[]>>;

const words = (): StepChoices => ({
  engine: (["claude", "chatgpt", "key", "local"] as const).map((id) => ({ id, words: [t(`meet.engine.${id}`)] })),
  voice: VOICES.map((v) => ({ id: v.id, words: [t(v.name)] })),
  light: (["night", "dusk", "day", "sun"] as const).map((id) => ({ id, words: [t(`meet.light.${id}`)] })),
  form: ALL_FORMS.map((id) => ({ id, words: [t(FORMS[id].name)] })),
  manner: ([0, 1, 2] as const).flatMap((x) => ([0, 1, 2] as const).map((y) => ({ id: `${x}${y}`, words: [mannerWords(`${x}${y}`)] }))),
  candour: (["push", "once", "along"] as const).map((id) => ({ id, words: [t(`meet.candour.${id}`)] })),
  hear: (["here", "half", "openai", "text"] as const).map((id) => ({ id, words: [t(`meet.hear.${id}`)] })),
});

let known: { locale: Locale; all: StepChoices } | null = null;

/** Asked for with every word that is heard, so they are put together once per language. */
export function stepChoices(): StepChoices {
  const locale = getLocale();
  if (known?.locale !== locale) known = { locale, all: words() };
  return known.all;
}
