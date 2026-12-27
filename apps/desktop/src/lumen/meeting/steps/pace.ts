// The short questions about how she should be, or she chooses. When she chooses, she takes what holds
// already and says so for each part of her; any of it can be changed later.

import { t } from "../../locale/t";
import { left } from "../kept";
import type { CardView } from "../view";
import type { LineId, Meet, StepEnd } from "../talk/meet";
import { choicesOf } from "./common";

/** She says that she works on it only while she does. A start that went wrong is tried again at the end, and one that is
 *  ready, or waits for an answer, is spoken of there. */
function opening(m: Meet): LineId {
  const { page, now } = m.work;
  if (page?.begun && now?.at === "on") return "m.q.w.v";
  if (page?.begun && now?.at === "done") return "m.q.l.v";
  return m.kept.wish && m.her.awake ? "m.q.v" : "m.q.l.v";
}

export const pace = (m: Meet) => async (): Promise<StepEnd> => {
  const open = () => left(m.kept, (s) => m.her.can(s));
  const n = open().length;
  const { rest } = m.wants;
  delete m.wants.rest;
  if (!n) return;
  m.view.setState({ mode: "talk", big: false });
  m.places.go("ask");
  if (rest) return hers();
  const cards: CardView[] = [
    { id: "ask", score: "asks", count: n, title: t("meet.pace.ask"), sub: t("meet.pace.ask.sub", { n }), suggested: true },
    { id: "auto", score: "takes", count: n, title: t("meet.pace.auto"), sub: t("meet.pace.auto.sub") },
  ];
  const a = await m.asks.ask({
    step: "pace",
    line: opening(m),
    why: "y.m",
    deck: { kind: "cards", cards, keys: true },
    choices: choicesOf(cards),
    yes: "ask",
    lead: 150,
    can: { later: false, decide: false },
    need: "y.m",
    // "you choose" is one of the two answers here
    idle: "g.idle",
    words(_text, x) {
      if (x.kind !== "decide" && x.kind !== "later" && x.kind !== "skip") return false;
      m.asks.answer({ kind: "pick", id: "auto", by: "words" });
      return true;
    },
  });
  if (a.kind === "back") return "back";
  if (a.kind !== "pick" || a.id !== "auto") {
    await m.mouth.speak("m.ask.a");
    return;
  }
  return hers();

  async function hers(): Promise<StepEnd> {
    await m.mouth.speak("g.decide");
    for (const step of open()) {
      m.her.set(step, m.her.usual(step), { hers: true });
      m.out.sound.pluck(0.2 + Math.random() * 0.6, 0.3);
      await m.run.wait(330);
    }
    m.her.postpone("twin");
    await m.run.wait(700);
    return { to: "summary" };
  }
};
