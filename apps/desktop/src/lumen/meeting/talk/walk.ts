// One walk through the whole meeting. The steps come in their order (kept.ts); what was answered already is
// not asked again; and at any moment the person may go back, go on, or change one thing that was decided
// before. Then exactly that one is asked again, and the meeting goes on where it was.

import type { EngineId } from "../../../lib/contract";
import { t } from "../../locale/t";
import { before, ORDER, SHORT, type ShortStep, type StepId } from "../kept";
import type { LabelId } from "../types";
import type { MindPick } from "./her";
import type { LineId, Meet, StepEnd } from "./meet";
import type { PlaceId } from "./places";

export type Steps = Readonly<Record<StepId, () => Promise<StepEnd>>>;

/** The mind she had while another one is being tried. */
interface Had {
  engine: EngineId | null;
  model: string;
  pick: MindPick | undefined;
}

export interface Walk {
  /** The step the person is in. */
  readonly at: StepId;
  /** One thing is asked once more; the rest of the meeting stands. */
  readonly again: boolean;
  /** Another engine takes over: she signs in to it with a new first message, or stays with the old one. */
  readonly swap: boolean;
  /** From this step to the end. */
  go(from: StepId): Promise<void>;
  /** Whatever is under way ends, and the meeting goes on from there. `say`: with these words. */
  jump(to: StepId, say?: LineId): Promise<void>;
  revisit(step: StepId): void;
  /** The introduction is long enough: on to the engine. */
  skip(): void;
  /** They have had enough of the short questions: the rest is hers. False when there is nothing of that to skip. */
  rest(): boolean;
  /** She is saying something longer, and it is long enough. */
  hurry(): void;
  onHurry(f: (() => void) | null): void;
  /** All of her, with every part to touch. */
  blueprint(on: boolean): void;
  /** The step behind a label of the blueprint. */
  touch(label: LabelId): void;
}

const at = (s: StepId) => ORDER.indexOf(s);
const isShort = (s: StepId): s is ShortStep => (SHORT as readonly StepId[]).includes(s);

const BEHIND: Record<LabelId, StepId> = {
  mind: "engine",
  voice: "voice",
  light: "light",
  form: "form",
  tone: "manner",
  hear: "hear",
  twin: "twin",
  habit: "twin",
};

export function createWalk(m: Meet, steps: Steps): Walk {
  const { scene, page } = m.out;
  let here: StepId = m.kept.at;
  let again = false;
  let had: Had | null = null;
  let hurry: (() => void) | null = null;
  let from: PlaceId = "ask";

  /** The step before this one, as the person sees it: a signature is not taken back, and what cannot be
   *  asked here is passed over. */
  function previous(step: StepId): StepId {
    const floor = at("wish");
    let i = at(step) - 1;
    while (i > floor && (ORDER[i] === "sign" || (isShort(ORDER[i]!) && !m.her.can(ORDER[i] as ShortStep)))) i -= 1;
    return ORDER[Math.max(floor, i)]!;
  }

  async function run(step: StepId): Promise<StepEnd> {
    here = step;
    return step === "engine" ? mind() : steps[step]();
  }

  /** What she thinks with. Whoever has a mind already falls asleep and wakes up with the other one. It is signed
   *  first, and she keeps the one she had when it is not, or when nothing comes back. */
  async function mind(): Promise<StepEnd> {
    const was: Had = { engine: m.engine, model: m.model, pick: m.her.picks.engine };
    const end = await steps.engine();
    if (end !== undefined || !m.her.awake || m.engine === was.engine) return end;
    had = was;
    m.her.asleep();
    here = "sign";
    const left = await steps.sign();
    keepMind();
    return left === undefined ? undefined : "stay";
  }

  /** Without an answer from the other one, she thinks with the mind she had. */
  function keepMind(): void {
    const was = had;
    had = null;
    if (!was || m.her.awake) return;
    m.first.callBack();
    m.engine = was.engine;
    m.model = was.model;
    if (was.pick) m.her.set("engine", was.pick, { now: true });
    m.her.wake();
  }

  async function go(first: StepId): Promise<void> {
    for (let i = at(first); i < ORDER.length; i++) {
      const step = ORDER[i]!;
      m.keep({ at: step });
      if (isShort(step) && (m.kept.did.includes(step) || !m.her.can(step))) continue;
      if (i > at("sign")) {
        await m.first.bring(false);
        await m.mind.bringAll();
        // as soon as she can think and knows what it is about, however they came here
        void m.work.begin();
      }
      const end = await run(step);
      if (end === "back") {
        const to = previous(step);
        m.her.reopen(to);
        i = at(to) - 1;
        await m.mouth.speak("g.back", { hold: 100 });
      } else if (end === "stay") i -= 1;
      else if (end) i = at(end.to) - 1;
    }
  }

  /** One thing again, and then on from where they were. */
  async function once(step: StepId, back: StepId): Promise<void> {
    const { due } = m.first;
    again = true;
    try {
      while ((await run(step)) === "stay");
    } finally {
      again = false;
    }
    // the first message was called back: the new one gets it, when it is signed
    await go(due && !m.first.due && !m.her.awake ? "sign" : back);
  }

  /** The page as it is between two steps, whatever was on it. */
  function tidy(): void {
    const { stage, line } = scene;
    m.run.halt();
    // they left the paper of another mind
    keepMind();
    m.mouth.cut();
    m.mouth.forget();
    m.hear.reset();
    m.pen.reset();
    m.asks.drop();
    m.ears.unsay();
    m.note();
    hurry = null;
    again = false;
    line.flat();
    line.word("");
    line.approve(0);
    line.clearInk();
    line.to({ a: 1, warm: 0, think: 0, dimMid: 0, her: 1, sign: 0, mark: 0 });
    stage.jump({ show: 1, fan: 1, field: 1, ringR: 1, ringA: 1, ringW: 2, crest: 1, think: 0, below: 0.35, eyeX: 0.5, rel: 0, sun: 0, hx: 0 });
    stage.to({ brow: 0, turn: 0, tilt: 0 });
    scene.twin.to({ a: 0 });
    m.places.lift(0);
    m.places.drop(0);
    page.field.set("");
    page.field.blur();
    m.view.setState({ mode: "talk", big: false, pen: null, naming: false, hint: "", blueprint: false, met: true });
    m.work.hold(false);
    m.mouth.off();
    m.her.unlit();
    m.her.names();
    m.places.go("ask");
    m.her.attend();
  }

  const walk: Walk = {
    get at() {
      return here;
    },
    get again() {
      return again;
    },
    get swap() {
      return had !== null;
    },
    go,
    async jump(to, say) {
      tidy();
      // before she is set up, all of her is drawn; from the engine on, what is open is only lines
      scene.stage.all(before(to, "engine"));
      m.her.recall();
      await m.run.quiet(
        (async () => {
          if (say) await m.mouth.speak(say, { hold: 200 });
          await go(to);
        })(),
      );
    },
    revisit(step) {
      const back = m.kept.at;
      if (step === here && m.asks.waiting) return void m.run.quiet(m.mouth.again());
      // it has not been asked yet and comes by itself, or there is nothing to come back to
      if (!before(step, back)) return void walk.jump(step);
      tidy();
      m.her.recall();
      void m.run.quiet(once(step, back));
    },
    skip() {
      if (before(here, "engine")) void walk.jump("engine");
    },
    rest() {
      // one thing that is asked once more is only that one
      if (!isShort(here) || again) return false;
      m.wants.rest = true;
      void walk.jump("pace");
      return true;
    },
    hurry() {
      hurry?.();
    },
    onHurry(f) {
      hurry = f;
    },
    blueprint(on) {
      const now = m.view.getState();
      if (on === now.blueprint || now.mode !== "talk" || scene.line.writing) return;
      m.view.setState({ blueprint: on });
      m.mouth.cut();
      if (on) {
        from = m.places.at;
        m.places.go("plate");
        // once she works on it, it has a place of its own
        if (m.kept.wish && !m.work.page) m.note({ text: t("meet.wish.note", { wish: m.kept.wish.short }) });
        void m.run.quiet(m.mouth.speak("g.plate", { aside: true, once: true }));
      } else {
        m.note();
        m.places.go(from);
        m.mouth.back();
      }
    },
    touch(label) {
      m.view.setState({ blueprint: false });
      walk.revisit(BEHIND[label]);
    },
  };
  return walk;
}
