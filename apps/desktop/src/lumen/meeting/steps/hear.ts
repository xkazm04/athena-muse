// How the two of them talk from tomorrow on. The microphone of this meeting ends with it; from then on she
// hears the person while a key is held, or not at all (ADR 0096). On this computer both need files, so the
// size stands on the card, and only the person can start that download: when she is asked to choose, she
// takes text.

import { t } from "../../locale/t";
import type { CardView } from "../view";
import { missing, writes, type HearPick } from "../talk/her";
import type { LineId, Meet, StepEnd } from "../talk/meet";
import { choicesOf } from "./common";
import { stateOf } from "./engine";

export const hear = (m: Meet) => async (): Promise<StepEnd> => {
  const { daemon } = m.out;
  m.view.setState({ mode: "talk", big: false });
  m.places.go("ask");
  const status = await m.run.keep(daemon.voice().catch(() => null));
  const mb = (pick: HearPick) => missing(status, pick).reduce((sum, x) => sum + x.mb, 0);
  const sub = (pick: "here" | "half"): Pick<CardView, "sub" | "closed"> => {
    if (!status?.here) return { sub: t("meet.engine.closed"), closed: true };
    const n = mb(pick);
    return { sub: n ? t(`meet.hear.${pick}.sub.get`, { n }) : t(`meet.hear.${pick}.sub`) };
  };
  const view = daemon.settings();
  const openai = !view?.local_only && stateOf(view?.engines?.find((e) => e.id === "codex")) === "ready";
  // the voice of this computer reads English only, so elsewhere she does not suggest it
  const ready = m.out.spoken() && !!status?.here && !mb("here");
  // what they named before is what she would take, as far as it can be had here
  const named = m.wants.hear;
  delete m.wants.hear;
  const can = named && (named === "text" || (named === "openai" ? openai : status?.here)) ? named : undefined;
  // what they said here, or once set; writing is also what the app starts with, so it says nothing yet
  const holds = m.her.usual("hear");
  const set = m.her.picks.hear ?? (holds === "text" ? undefined : holds);
  // who has been talking to her will want to go on talking, and who has listened to her, to go on listening
  const listens = m.view.getState().soundOn && m.out.spoken() && !!status?.here;
  const mine = can ?? set ?? (ready || (m.ears.on && status?.here) ? "here" : listens ? "half" : "text");
  const cards: CardView[] = [
    { id: "here", score: "talk", title: t("meet.hear.here"), ...sub("here") },
    { id: "half", score: "half", title: t("meet.hear.half"), ...sub("half") },
    ...(openai ? [{ id: "openai", mark: "openai", title: t("meet.hear.openai"), sub: t("meet.hear.openai.sub") } as const] : []),
    { id: "text", score: "text", title: t("meet.hear.text"), sub: t("meet.hear.text.sub") },
  ];
  const a = await m.asks.ask({
    step: "hear",
    counted: true,
    line: "h.q",
    quick: "h.q.s",
    why: "y.h",
    about: "hear",
    deck: { kind: "cards", keys: true, cards: cards.map((c) => ({ ...c, suggested: c.id === mine })) },
    choices: choicesOf(cards),
    suggested: mine,
    decides: set ?? (ready ? "here" : "text"),
    hint: (id) => `h.${id as HearPick}.h` as LineId,
  });
  if (a.kind === "back") return "back";
  if (a.kind === "later") {
    m.her.postpone("hear");
    await m.mouth.speak("g.later", { hold: 200 });
    return;
  }
  if (a.kind !== "pick") return "stay";
  if (a.by === "her") {
    m.her.set("hear", a.id, { hers: true });
    await m.mouth.speak(set || ready ? "g.decide" : "h.auto", { hold: 200 });
    return m.asks.pace();
  }
  const pick = a.id as HearPick;
  m.her.set("hear", pick);
  // whoever wants to write from now on is not listened to any longer
  if (writes(pick)) m.ears.close();
  // the card said how much it is, and they took it
  for (const x of missing(status, pick))
    daemon.installVoice(x.side, x.mb).catch((e: unknown) => {
      m.note({ text: daemon.why(e) }, 12_000);
      m.mind.soon("h.fail");
    });
  await m.mouth.speak(`h.${pick}.a` as LineId, { hold: 200 });
  await m.asks.pace();
};
