// What can be chosen in each step, by the words that stand on the page. A sentence may name a thing of a step
// that is not open ("use Claude, keep it short, and make it dark"); then it is understood from here.

import { calledBy, everyone } from "../../athenas/known";
import { useMain } from "../../../main/store";
import { useShelf } from "../../athenas/shelf";
import { getLocale, t, type Locale } from "../../locale/t";
import type { StepId } from "../kept";
import type { Choice } from "../understand";
import { VOICES } from "../voices";
import { mannerWords } from "./her";

export type StepChoices = Partial<Record<StepId, readonly Choice[]>>;

/** The free trial is named only where there is one. */
const invited = (): boolean => useMain.getState().settings?.engines?.some((o) => o.id === "athena_trial") ?? false;

const words = (): StepChoices => ({
  engine: ([...(["claude", "chatgpt", "muse", "key", "local"] as const), ...(invited() ? (["invite"] as const) : [])]).map((id) => ({ id, words: [t(`meet.engine.${id}`)] })),
  voice: VOICES.map((v) => ({ id: v.id, words: [t(v.name)] })),
  light: (["night", "dusk", "day", "sun"] as const).map((id) => ({ id, words: [t(`meet.light.${id}`)] })),
  form: everyone().map((id) => ({ id, words: calledBy(id) })),
  manner: ([0, 1, 2] as const).flatMap((x) => ([0, 1, 2] as const).map((y) => ({ id: `${x}${y}`, words: [mannerWords(`${x}${y}`)] }))),
  candour: (["push", "once", "along"] as const).map((id) => ({ id, words: [t(`meet.candour.${id}`)] })),
  hear: (["here", "half", "openai", "text"] as const).map((id) => ({ id, words: [t(`meet.hear.${id}`)] })),
});

let known: { locale: Locale; shelf: object; invited: boolean; all: StepChoices } | null = null;

/** Asked for with every word that is heard, so they are put together once per language and for whoever is here. */
export function stepChoices(): StepChoices {
  const locale = getLocale();
  const { cards: shelf } = useShelf.getState();
  if (known?.locale !== locale || known.shelf !== shelf || known.invited !== invited()) known = { locale, shelf, invited: invited(), all: words() };
  return known.all;
}
