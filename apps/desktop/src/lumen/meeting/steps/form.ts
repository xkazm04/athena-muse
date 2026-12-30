// Who she is on the screen: every form she has, at once, and each of them alive (ADR 0109). A touch on a
// seat, or a name, and she changes on the stage: the one who stands there falls asleep into the line, the
// next one wakes up out of it and says one sentence in this form. The seat of the one on the stage is empty;
// touching it keeps her.
//
// Who there is, is known in one place (lumen/athenas/known.ts): the fourteen, and whoever else is on this computer.
// Nothing here, and no line she says, counts them.

import { calledBy, everyone, herald, nameOf, toldOf } from "../../athenas/known";
import { DEFAULT_FORM, isBuiltIn, isForm, type Chimes } from "../forms";
import type { AthenaForm } from "../types";
import type { Deck } from "../view";
import type { LineId, Meet, StepEnd } from "../talk/meet";

/** A hand that rests on a seat for so long means her: she gets ready before she is asked. */
const READY_MS = 220;
/** The arrow keys move on quickly: she comes when they stop. */
const STEP_MS = 260;
/** She just left her seat: a second touch of the same finger does not choose her yet. */
const LEFT_MS = 650;
/** One form has to be far enough gone before the next one comes. */
const TURNED_S = 1.05;

export const form = (m: Meet) => async (): Promise<StepEnd> => {
  const { sound, page } = m.out;
  const { stage, line } = m.out.scene;
  if (!stage.form) return;
  m.view.setState({ mode: "talk", big: false });
  m.places.go("seats");
  // whoever chooses how she looks sees her whole, whatever is still open in her
  stage.all(true);

  const was = m.cast.who;
  let live = true;
  let wish: AthenaForm | null = null;
  let round = 0;
  /** Where the arrow keys are in the row. */
  let stepped: AthenaForm | null = null;
  let left = 0;
  let ready: ReturnType<typeof setTimeout> | undefined;
  let step: ReturnType<typeof setTimeout> | undefined;
  const chimes: Chimes = {
    tick: sound.tick,
    pluck: sound.pluck,
    chord: sound.chord,
    later: (ms, f) => m.run.later(ms, () => live && f()),
  };
  const all = everyone();
  const forms = all.map((id) => ({ id, name: nameOf(id) }));
  /** What she says of herself: a line she knows by heart, or, of somebody of their own, one that is made now. */
  const hersIs = (id: AthenaForm) => (isBuiltIn(id) ? m.mouth.speak(`form.${id}` as LineId, { once: true }) : m.mouth.tell(toldOf(id), { once: true }));
  const deck = (): Deck => ({ kind: "seats", forms, chosen: stage.form, tried: wish });
  const show_ = () => live && m.asks.change(deck());
  const until = async (done: () => boolean, ms: number) => {
    for (const end = performance.now() + ms; !done() && performance.now() < end; ) await m.run.real(40);
  };
  const back = async (rest: number) => {
    await m.run.wait(rest);
    if (live && m.asks.waiting && !wish) m.mouth.back();
  };

  /** Shows her in this form. The newest wish counts. `mine`: it was asked for, not only next in the row. */
  const show = (id: AthenaForm, mine = true) =>
    m.run.quiet(
      (async () => {
        if (mine) round += 1;
        if (wish === id) return;
        m.mouth.cut();
        if (id === stage.form) {
          const turned = wish !== null;
          wish = null;
          show_();
          void m.cast.wear(id);
          if (!turned) await hersIs(id);
          return back(turned ? 0 : 900);
        }
        wish = id;
        const gone = () => !live || wish !== id;
        m.mouth.off();
        // "here are the others" is no news any more
        m.mouth.shorten("form.q.s");
        show_();
        // her light goes ahead of her along the line, and again for as long as she is on her way
        const { w } = page.size();
        const send = () => {
          const b = page.box(id);
          const x = b ? (b.left + b.right) / 2 : w / 2;
          line.hit(x, 9, 26);
          line.run("hot", 0.42, x / w, 0.5);
        };
        send();
        const more = setInterval(send, 950);
        try {
          if (!(await m.run.keep(m.cast.wear(id, () => until(() => gone() || stage.turned > TURNED_S, 2000))))) return;
        } catch (e) {
          if (gone() || !live) return;
          // she cannot be had right now, and says so
          if (stage.form === id) throw e;
          wish = null;
          show_();
          await m.mouth.speak("form.no", { once: true });
          return back(900);
        } finally {
          clearInterval(more);
        }
        if (!live) return;
        left = performance.now();
        show_();
        herald(id, chimes);
        m.run.later(400, () => live && line.hit(w / 2, 12, 40));
        await until(() => gone() || stage.awake > 0.8, 7000);
        if (gone()) return;
        wish = null;
        show_();
        await hersIs(id);
        return back(900);
      })(),
    );

  /** All of them, one after the other. Any wish of the person's own ends it. */
  const parade = () =>
    void m.run.quiet(
      (async () => {
        round += 1;
        const me = round;
        for (const id of all.filter((x) => x !== stage.form)) {
          await show(id, false);
          await m.run.real(500);
          if (!live || me !== round) return;
        }
      })(),
    );
  const beside = (by: number, from = stepped ?? wish ?? stage.form ?? DEFAULT_FORM) => all[(Math.max(0, all.indexOf(from)) + by + all.length) % all.length]!;
  const over = (id: string | null) => {
    clearTimeout(ready);
    const next = id !== null && isForm(id) ? id : null;
    if (next && next !== stage.form)
      ready = setTimeout(() => {
        if (live && !wish) void stage.have(next, stage.light).catch(() => {});
      }, READY_MS);
  };

  /** The one who stands there stays, unless another one is on her way. */
  function take(): void {
    const now = stage.form;
    if (now && (!wish || wish === now)) m.asks.answer({ kind: "pick", id: now, by: "hand" });
  }

  const a = await m.asks.ask({
    step: "form",
    counted: true,
    line: "form.q",
    quick: "form.q.s",
    why: "y.form",
    about: "form",
    deck: deck(),
    choices: all.map((id) => ({ id, words: calledBy(id) })),
    suggested: was,
    lead: 200,
    tried: () => wish ?? stage.form,
    show: (id) => isForm(id) && void show(id),
    press(id) {
      if (!isForm(id)) return;
      if (id !== stage.form || wish) return void show(id);
      if (performance.now() - left > LEFT_MS) m.asks.answer({ kind: "pick", id, by: "hand" });
    },
    over,
    all: parade,
    step_(by) {
      const id = beside(by);
      stepped = id;
      over(id);
      m.asks.near(id);
      clearTimeout(step);
      step = setTimeout(() => {
        m.asks.near(null);
        stepped = null;
        void show(id);
      }, STEP_MS);
    },
    enter: take,
    on(act) {
      if (act.do === "keep") take();
    },
    answered() {
      live = false;
      clearTimeout(ready);
      clearTimeout(step);
    },
  });
  live = false;
  m.her.bare();

  if (a.kind !== "pick" || !isForm(a.id)) {
    if (m.cast.who !== was) void m.cast.wear(was).catch(() => {});
    if (a.kind === "back") return "back";
    m.her.postpone("form");
    await m.mouth.speak("g.later", { hold: 200 });
    return;
  }
  const { id } = a;
  if (stage.form !== id) {
    try {
      await m.run.keep(m.cast.wear(id, () => until(() => stage.turned > TURNED_S, 2000)));
    } catch {
      await m.mouth.speak("form.no", { hold: 300 });
      return "stay";
    }
    live = true;
    herald(id, chimes);
  }
  const hers = a.by === "her";
  m.her.set("form", id, { hers });
  stage.keep();
  await until(() => stage.turned > 0.4 && stage.awake > 0.8, 7000);
  await m.mouth.speak(hers ? "g.decide" : "form.a", { hold: 200 });
  live = false;
  await m.asks.pace();
};
