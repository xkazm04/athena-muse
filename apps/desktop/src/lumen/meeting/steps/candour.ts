// What she does when she thinks the person is wrong. The three answers are the three ways her mind really
// has (src/athena/manner.py): she tests a plan, she says it once with the reason, or she goes along and
// speaks up only when it would do harm.

import { t } from "../../locale/t";
import type { CardView } from "../view";
import type { CandourPick } from "../talk/her";
import type { Meet, StepEnd } from "../talk/meet";
import { choicesOf, choose } from "./common";

export const candour = (m: Meet) => async (): Promise<StepEnd> => {
  m.view.setState({ mode: "talk", big: false });
  m.places.go("ask");
  const mine = m.her.usual("candour");
  const cards: CardView[] = (["push", "once", "along"] as const).map((id) => ({
    id,
    score: id,
    title: t(`meet.candour.${id}`),
    sub: t(`meet.candour.${id}.sub`),
    suggested: id === mine,
  }));
  return choose(
    m,
    {
      step: "candour",
      line: "c.q",
      quick: "c.q.s",
      why: "y.c",
      about: "tone",
      deck: { kind: "cards", cards, keys: true },
      choices: choicesOf(cards),
      suggested: mine,
      hint: (id) => `c.${id as CandourPick}.h`,
    },
    (id) => `c.${id as CandourPick}.a`,
  );
};
