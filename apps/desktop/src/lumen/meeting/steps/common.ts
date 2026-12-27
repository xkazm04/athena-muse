// What the steps have in common: how a choice between cards is asked and what follows from it, and the
// question whether she understood something rightly.

import { t, type MessageKey } from "../../locale/t";
import type { ShortStep } from "../kept";
import type { Choice } from "../understand";
import type { CardView } from "../view";
import type { Answer, LineId, Meet, Question, StepEnd } from "../talk/meet";

/** The cards as choices: what stands on them is what can be said. */
export const choicesOf = (cards: readonly CardView[]): Choice[] => cards.map((c) => ({ id: c.id, words: [c.title] }));

/** One of the short questions, from the asking to the change it makes in her. */
export async function choose(m: Meet, q: Question & { step: ShortStep }, ack?: (id: string) => LineId | null): Promise<StepEnd> {
  const a = await m.asks.ask({ counted: true, ...q });
  if (a.kind === "back") return "back";
  if (a.kind === "later") {
    m.her.postpone(q.step);
    await m.mouth.speak("g.later", { hold: 200 });
    return;
  }
  if (a.kind !== "pick") return "stay";
  const hers = a.by === "her";
  m.her.set(q.step, a.id, { hers });
  const line = hers ? "g.decide" : ack?.(a.id);
  if (line) await m.mouth.speak(line, { hold: 160 });
  await m.asks.pace();
}

/** Yes or no, on two chips under what is meant. Other words than these two are an answer, too. */
export function confirm(m: Meet, q: Omit<Question, "deck" | "choices"> & { yes_: MessageKey; no_: MessageKey }): Promise<Answer> {
  const { yes_, no_, ...rest } = q;
  const cards: CardView[] = [
    { id: "yes", title: t(yes_), suggested: true },
    { id: "no", title: t(no_) },
  ];
  return m.asks.ask({
    ...rest,
    deck: { kind: "cards", chips: true, cards },
    choices: choicesOf(cards),
    yes: "yes",
    can: { back: false, later: false, decide: false, ...rest.can },
  });
}
