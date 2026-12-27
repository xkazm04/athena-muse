// The light the window stands in. A card under the hand shows it at once, over the whole page; when the hand
// leaves without choosing, the light goes back.

import { t } from "../../locale/t";
import { lightAt, SKY } from "../lights";
import type { Light } from "../types";
import type { CardView } from "../view";
import type { Meet, StepEnd } from "../talk/meet";
import { choicesOf, choose } from "./common";

/** From one card to the next the hand passes over nothing for a moment. */
const GAP_MS = 170;

export const light = (m: Meet) => async (): Promise<StepEnd> => {
  const { stage } = m.out.scene;
  m.view.setState({ mode: "talk", big: false });
  m.places.go("ask");
  let gap: ReturnType<typeof setTimeout> | undefined;
  let chosen = false;
  /** They asked to see this one: it stays until they say something else. */
  let shown: string | null = null;
  const of = (id: string): Light => (id === "sun" ? lightAt(m.out.now()) : (id as Light));
  m.lights.onNext(() => {
    shown = null;
  });
  // the other lights come ahead, so that the first look at one is not a wait
  if (stage.form) for (const l of SKY) void stage.fetch(stage.form, l).catch(() => {});
  const cards: CardView[] = [
    { id: "night", mark: "night", title: t("meet.light.night"), sub: t("meet.light.night.sub") },
    { id: "dusk", mark: "dusk", title: t("meet.light.dusk"), sub: t("meet.light.dusk.sub") },
    { id: "day", mark: "day", title: t("meet.light.day"), sub: t("meet.light.day.sub") },
    { id: "sun", mark: "sun", title: t("meet.light.sun"), sub: t("meet.light.sun.sub") },
  ];
  const mine = m.her.usual("light");
  try {
    const end = await choose(
      m,
      {
        step: "light",
        line: "l.q",
        quick: "l.q.s",
        why: "y.l",
        about: "light",
        deck: { kind: "cards", keys: true, cards: cards.map((c) => ({ ...c, suggested: c.id === mine })) },
        choices: choicesOf(cards),
        suggested: mine,
        hint: (id) => (id === "sun" ? "l.sun.h" : null),
        tried: () => shown,
        show(id) {
          shown = id;
          clearTimeout(gap);
          void m.lights.go(of(id));
          void m.run.quiet(m.asks.reply(id === "sun" ? "l.sun.h" : "g.keep", 1500));
        },
        // "no", to the one they wanted to see: the page goes back
        words(_text, x) {
          if (!shown || (x.kind !== "no" && x.kind !== "next" && x.kind !== "previous")) return false;
          shown = null;
          void m.lights.go(m.lights.stands);
          void m.run.quiet(m.mouth.again());
          return true;
        },
        // a finger that has chosen leaves the card, too
        answered() {
          chosen = true;
          clearTimeout(gap);
        },
        over(id) {
          clearTimeout(gap);
          if (chosen) return;
          if (id) void m.lights.go(of(id));
          else gap = setTimeout(() => void m.lights.go(shown ? of(shown) : m.lights.stands), GAP_MS);
        },
      },
      (id) => (id === "sun" ? "l.sun.a" : "l.a"),
    );
    if (end === "back" || m.kept.later.includes("light")) void m.lights.go(m.lights.stands);
    return end;
  } finally {
    clearTimeout(gap);
    m.lights.onNext(null);
  }
};
