// Her voice, chosen by ear. A touch plays one, "This one" takes it. What is played is short and the same in
// every voice, so that only the voice is compared.

import { t } from "../../locale/t";
import type { VoiceId } from "../types";
import type { Deck } from "../view";
import { VOICES } from "../voices";
import type { Meet, StepEnd } from "../talk/meet";

const IDS = VOICES.map((v) => v.id);
const isVoice = (id: string): id is VoiceId => (IDS as readonly string[]).includes(id);

export const voice = (m: Meet) => async (): Promise<StepEnd> => {
  const { sound } = m.out;
  m.view.setState({ mode: "talk", big: false });
  m.places.go("ask");
  await m.run.keep(sound.load("previews").catch(() => {}));
  const was = sound.voice;
  let on: VoiceId | null = null;
  const deck = (): Deck => ({ kind: "voices", on, voices: VOICES.map((v) => ({ id: v.id, name: t(v.name), accent: t(v.accent) })) });
  const play = (id: string) => {
    if (!isVoice(id) || (on === id && m.mouth.busy)) return;
    on = id;
    sound.voice = id;
    m.asks.change(deck());
    void m.run.quiet(m.asks.reply("v.pv", 900, { sample: true }));
  };
  const beside = (from: VoiceId, by: number) => IDS[(IDS.indexOf(from) + by + IDS.length) % IDS.length]!;
  const a = await m.asks.ask({
    step: "voice",
    counted: true,
    line: "v.q",
    quick: "v.q.s",
    why: "y.v",
    about: "voice",
    deck: deck(),
    choices: VOICES.map((v) => ({ id: v.id, words: [t(v.name), t(v.accent)] })),
    suggested: m.voice,
    lead: 200,
    tried: () => on,
    show: play,
    press: play,
    step_: (by) => play(on ? beside(on, by) : IDS[by > 0 ? 0 : IDS.length - 1]!),
    enter: () => (on ? m.asks.answer({ kind: "pick", id: on, by: "hand" }) : play(m.voice)),
    on(act) {
      if (act.do === "keep" && on) m.asks.answer({ kind: "pick", id: on, by: "hand" });
    },
  });
  if (a.kind === "back") {
    sound.voice = was;
    return "back";
  }
  if (a.kind !== "pick" || !isVoice(a.id)) {
    sound.voice = was;
    m.her.postpone("voice");
    await m.mouth.speak("g.later", { hold: 200 });
    return;
  }
  const hers = a.by === "her";
  m.her.set("voice", a.id, { hers });
  await m.run.keep(sound.load(a.id).catch(() => {}));
  await m.mouth.speak(hers ? "g.decide" : "v.a", { hold: 200 });
  await m.asks.pace();
};
