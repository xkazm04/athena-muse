// How she puts things. One ring in a field between plain and kind, short and full; the same made-up news is
// said nine ways, so that what is chosen is seen and heard before it is kept. The nine places are nine different
// instructions in her mind (talk/her.ts).

import type { Deck } from "../view";
import { isManner, mannerWords, type MannerPick } from "../talk/her";
import type { LineId, Meet, StepEnd } from "../talk/meet";
import { lineText } from "../talk/speak";

/** The ring rests: she says it that way. */
const PLAY_MS = 420;
const clamp = (v: number) => Math.max(0, Math.min(2, v));
const pickAt = (x: number, y: number) => `${Math.round(clamp(x))}${Math.round(clamp(y))}` as MannerPick;
const pointOf = (p: MannerPick): [number, number] => [Number(p[0]), Number(p[1])];

const SMILE = [0.02, 0.16, 0.44] as const;
const BROW = [-0.12, 0, 0.28] as const;

export const manner = (m: Meet) => async (): Promise<StepEnd> => {
  const { stage } = m.out.scene;
  m.view.setState({ mode: "talk", big: false });
  m.places.go("field");
  // she begins where they are: what they said here, else what the settings say, else what their pace says
  const set = m.her.usual("manner");
  const early = !m.her.manner() && set === "11" && m.kept.quick;
  let on: MannerPick = early || !isManner(set) ? "10" : set;
  let at = pointOf(on);
  let held = false;
  let heard = false;
  let rest: ReturnType<typeof setTimeout> | undefined;
  const deck = (): Deck => ({ kind: "manner", at: [at[0], at[1]], on, held, title: mannerWords(on), sample: lineText(`o.o.${on}` as LineId) });
  const say = () => {
    heard = true;
    clearTimeout(rest);
    void m.run.quiet(m.asks.reply(`o.o.${on}` as LineId, 1600));
  };
  const to = (x: number, y: number) => {
    at = [clamp(x), clamp(y)];
    const next = pickAt(x, y);
    if (next !== on) {
      on = next;
      const [i, j] = pointOf(on);
      stage.to({ smile: SMILE[i]!, brow: BROW[i]! });
      m.out.sound.tick(0.5, 700 + i * 200 - j * 90);
      m.mouth.cut();
      m.mouth.show(`o.o.${on}` as LineId);
      clearTimeout(rest);
      rest = setTimeout(say, PLAY_MS);
    }
    m.asks.change(deck());
  };
  /** The ring goes to a place of its own accord: a key, or a word. */
  const place = (p: MannerPick) => {
    const [x, y] = pointOf(p);
    held = false;
    if (p === on) return say();
    to(x, y);
  };
  const keep = () => m.asks.answer({ kind: "pick", id: on, by: "hand" });

  const a = await m.asks.ask({
    step: "manner",
    counted: true,
    line: early ? "o.q.b" : "o.q",
    quick: early ? "o.q.b" : "o.q.s",
    why: "y.o",
    about: "tone",
    deck: deck(),
    choices: ([0, 1, 2] as const).flatMap((x) => ([0, 1, 2] as const).map((y) => ({ id: `${x}${y}`, words: [mannerWords(`${x}${y}`)] }))),
    suggested: on,
    tried: () => on,
    show: (id) => isManner(id) && place(id),
    enter: keep,
    step_: (by) => place(pickAt(pointOf(on)[0] + by, pointOf(on)[1])),
    rise: (by) => place(pickAt(pointOf(on)[0], pointOf(on)[1] + by)),
    on(act) {
      if (act.do === "keep") return keep();
      if (act.do !== "move") return;
      const lifted = held && !act.held;
      held = act.held;
      to(act.at[0], act.at[1]);
      if (!lifted) return;
      at = pointOf(on);
      m.asks.change(deck());
      if (!heard || !m.mouth.busy) say();
    },
  });
  clearTimeout(rest);
  stage.to({ brow: 0 });
  if (a.kind === "back") return "back";
  if (a.kind !== "pick" || !isManner(a.id)) {
    m.her.postpone("manner");
    await m.mouth.speak("g.later", { hold: 150 });
    return;
  }
  m.her.set("manner", a.id, { hers: a.by === "her" });
  await m.mouth.speak(`o.a.${a.id[1]}` as LineId, { hold: 150 });
  await m.asks.pace();
};
