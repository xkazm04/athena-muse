// She asks whether she may hear you; she never takes it. The browser asks once more, and one touch on the dot
// ends it at any time (ADR 0114). What her ears need may be a download: its size stands on the card, and
// she goes on talking while it comes.

import { t } from "../../locale/t";
import { before } from "../kept";
import type { CardView } from "../view";
import type { Opened } from "../talk/ears";
import type { Meet, StepEnd } from "../talk/meet";
import { choicesOf } from "./common";

export const ears = (m: Meet) => async (): Promise<StepEnd> => {
  if (m.ears.on || m.ears.way === "never" || m.ears.way === "language") return;
  // asked for later on, it is no part of the introduction
  m.view.setState(before(m.kept.at, "engine") ? { mode: "intro", big: true } : { mode: "talk", big: false });
  m.places.go("ask", 2);
  const cards: CardView[] = [
    { id: "yes", score: "speak", title: t("meet.ears.yes"), sub: m.ears.size ? t("meet.ears.yes.get", { n: m.ears.size }) : t("meet.ears.yes.here"), suggested: true },
    { id: "no", score: "write", title: t("meet.ears.no"), sub: t("meet.ears.no.sub") },
  ];
  const here = m.ears.here;
  let opened: Promise<Opened> | null = null;
  await m.asks.ask({
    step: "ears",
    line: "m.ear",
    why: "y.ear",
    deck: { kind: "cards", cards, keys: true },
    choices: choicesOf(cards),
    yes: "yes",
    can: { back: false, later: false, decide: false },
    // the browser gives the microphone only inside the touch itself
    answered(a) {
      if (a.kind === "pick" && a.id === "yes") opened = m.ears.open(true);
    },
  });
  if (!opened) {
    await m.mouth.speak("n.name.l", { hold: 260 });
    return;
  }
  const got = await m.run.keep(opened as Promise<Opened>);
  if (got === "open") await m.mouth.speak(here ? "ear.ok" : "ear.yes", { hold: 240 });
  if (got === "refused") await m.mouth.speak("ear.fail", { hold: 300 });
};
