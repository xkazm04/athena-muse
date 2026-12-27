// Her first thought. The signed message goes out, and the wait is shown as it is: who has it, and for how
// many seconds. When the answer is here she opens her eyes. If they had something on their mind, the lines
// beside her rise into a picture of it while she says what she thinks about it, and the person may answer.
//
// It never holds anybody up. After a while she suggests to go on, and wakes up between two questions, when
// the answer comes.

import type { CandidateProbe } from "../../../lib/contract";
import { t } from "../../locale/t";
import type { LineId, Meet } from "./meet";
import { engineName } from "./mind";

/** What became of the first message. */
export type Sent =
  | { ok: true; probe: CandidateProbe }
  /** She has no mind yet, and why. `probe`: an answer did come, and only the engine could not be made hers.
   *  `held`: that one changes only when the person insists. `back`: it was called back. */
  | { ok: false; why: string; probe?: CandidateProbe; held?: boolean; back?: true };

export interface First {
  /** Waits for it. `later`: it takes long, and she goes on without it; she will wake up when it is there. */
  wait(sent: Promise<Sent>): Promise<Sent | "later">;
  /** She opens her eyes, and says what she thought. */
  wake(probe: CandidateProbe): Promise<void>;
  /** Between two questions: if the answer has come by now, she wakes up. `last`: the meeting is about to end,
   *  so she waits for it a while. */
  bring(last: boolean): Promise<void>;
  /** The message is out, and nothing has come back. */
  readonly due: boolean;
  /** Once it has. */
  readonly back: Promise<unknown>;
  /** It is not meant any more: the words or the engine have changed. Whatever comes back counts for nothing. */
  callBack(): void;
}

/** The message that is out: to whom, and since when. */
interface Out {
  sent: Promise<Sent>;
  engine: string;
  since: number;
  /** Her label counts the seconds, wherever the conversation is meanwhile. */
  clock: ReturnType<typeof setInterval>;
}

const COUNT_FROM_S = 2.6;
/** So long she waits for the wish's own page before she says that she starts on it. */
const PAGE_MS = 400;
const MOMENT_MS = 7000;
const LONG_MS = 15_000;
const LAST_MS = 25_000;

/** The day and the time of day, as she names them. After midnight it is nobody's evening any more, and no new
 *  day for somebody who is still up. */
export function dayLine(at: Date): LineId {
  const h = at.getHours();
  return h < 5 ? "t.n" : `t.${at.getDay() as Day}.${h < 12 ? "m" : h < 17 ? "a" : "e"}`;
}
type Day = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export function createFirst(m: Meet): First {
  const { scene, sound, page } = m.out;
  let due: Out | null = null;

  /** It is back, or it does not matter any more. */
  function over(): void {
    if (!due) return;
    clearInterval(due.clock);
    due = null;
    m.her.busy("mind", "");
  }

  /** The wait as it is: who has it, and for how many seconds. */
  async function watch(x: Out, ms: number | null): Promise<Sent | undefined> {
    let on = true;
    const count = () => {
      if (!on || due !== x) return;
      const s = (performance.now() - x.since) / 1000;
      if (s > COUNT_FROM_S) m.note({ text: t("meet.out.for", { engine: x.engine, n: Math.floor(s) }) });
      m.run.later(250, count);
    };
    count();
    try {
      return await m.run.keep(ms === null ? x.sent : Promise.race([x.sent, m.run.real(ms).then(() => undefined)]));
    } finally {
      on = false;
    }
  }

  /** Only she, in the middle. */
  const alone = () => {
    scene.stage.to({ eyeX: 0.5, hx: 0, turn: 0 });
    scene.twin.to({ a: 0 });
  };

  async function opens(): Promise<void> {
    const { stage, line } = scene;
    m.view.setState({ mode: "hush" });
    alone();
    stage.rise(true);
    m.places.go("close", 1.7);
    sound.chord([73.42, 146.83, 220, 293.66, 440, 587.33], 0.045, 1.5, 5, 0.11);
    await m.run.wait(500);
    // she looks at the line first, then at you
    const { w, h } = page.size();
    stage.look([w / 2, h * 0.62]);
    stage.to({ lid: 0.55 }, 5);
    await m.run.wait(420);
    stage.to({ lid: 0.82 }, 9);
    await m.run.wait(200);
    m.her.wake();
    stage.to({ lid: 0, brow: 0.5 }, 3.2);
    line.run("hot", 1.6);
    m.note();
    await m.run.wait(1050);
    stage.look("you");
    stage.to({ brow: 0, smile: 0.3 }, 1.6);
    await m.run.wait(650);
    await m.mouth.speak("t.there", { hold: 760 });
  }

  /** The lines beside her rise into what she is thinking of, and she says it. Then she starts on it, and what she was
   *  thinking of goes with them through the rest of the meeting (work.ts). */
  async function thinks(probe: CandidateProbe): Promise<void> {
    const { stage, line } = scene;
    const wish = m.kept.wish!;
    const at = { rx: 0.705, ry: 0.375, rh: 0.6 };
    const { w, h } = page.size();
    m.work.hold(true);
    stage.picture(wish.picture, wish.text);
    stage.jump({ rel: 0, sun: 0, made: 1, ...at });
    stage.to({ smile: 0.16 }, 3);
    m.places.go("think", 1.7);
    stage.to({ turn: 0.2 }, 1.6);
    stage.look([w * at.rx, h * at.ry]);
    await m.run.wait(520);
    stage.to({ rel: 1 }, 1.5);
    sound.chord([146.83, 196, 293.66, 392], 0.035, 1.2, 4.2, 0.12);
    await m.run.wait(980);

    // her last sentence is the question: with it she turns to you, and from then on you may answer
    const words = (probe.reply ?? "").trim();
    const all = words.split(/\s+/);
    const starts = all.reduce((from, x, i) => (i < all.length - 1 && /[.?!؟]$/.test(x) ? i + 1 : from), 0);
    const tag = t("meet.wrote", { engine: engineName(probe.engine) });
    const answer = m.asks.ask({
      step: "sign",
      deck: null,
      text: words,
      tag: isSimulated(probe) ? t("meet.wrote.simulated") : tag,
      choices: [],
      free: true,
      can: { back: false, decide: false },
      invite: "answer",
      from: starts,
      opened() {
        stage.look("you");
        stage.to({ turn: 0.1, brow: 0.22 }, 2.4);
      },
    });
    const a = await answer;
    const told = a.kind === "text" ? a.text : "";
    m.keep({ wish: { ...wish, asked: words, ...(told ? { told } : {}) } });
    if (told) {
      // one thing in the picture is theirs, and waited for this
      line.run("warm", 1.1);
      stage.to({ sun: 1 }, 1.4);
      stage.nod(0.7);
    }
    const begun = await m.run.keep(Promise.race([m.work.begin(), m.run.real(PAGE_MS).then(() => false)]));
    let moved = false;
    const aside = () => {
      if (moved) return;
      moved = true;
      stage.look("you");
      stage.to({ brow: 0 }, 1.5);
      alone();
      goesOn();
      m.work.hold(false);
    };
    if (told) return m.mind.follow(told, begun ? "n.go" : "n.a", aside);
    await m.mouth.speak(begun ? "n.go.l" : "g.later", { hold: 260, cue: aside });
    aside();
  }

  /** She is in the middle again, where the next question will be. */
  function goesOn(): void {
    m.view.setState({ mode: "talk" });
    scene.stage.to({ smile: 0.14 }, 4);
    m.her.bare();
    m.places.go("ask", 2.2);
  }

  const first: First = {
    async wait(sent) {
      const { stage, line } = scene;
      stage.to({ think: 1 });
      line.to({ think: 1 });
      m.note({ text: t("meet.out") });
      // whatever happens to the conversation meanwhile, the message is out: she wakes up when it is back
      over();
      const since = performance.now();
      const x: Out = {
        sent,
        engine: m.engine ? engineName(m.engine) : "",
        since,
        clock: setInterval(() => m.her.busy("mind", t("meet.label.thinking", { n: Math.floor((performance.now() - since) / 1000) })), 250),
      };
      due = x;
      let got = await watch(x, MOMENT_MS);
      if (!got) {
        void m.run.quiet(m.mouth.speak("s.wait", { once: true }));
        // another mind for somebody who is awake already: there is nothing to go on with
        got = await watch(x, m.walk.swap ? null : LONG_MS);
      }
      if (got) {
        if (due === x) over();
        return got;
      }
      await m.mouth.speak("s.on", { hold: 300 });
      m.note();
      stage.to({ think: 0.4 });
      line.to({ think: 0.5 });
      return "later";
    },
    async wake(probe) {
      const { stage, line } = scene;
      // from this moment on she can think, also when somebody goes somewhere else before her eyes are open
      m.her.wake({ eyes: false });
      m.note({ text: isSimulated(probe) ? t("meet.back.simulated") : t("meet.back.in", { engine: engineName(probe.engine) }) });
      stage.to({ think: 0 });
      line.to({ think: 0, sign: 0 });
      await m.run.wait(800);
      await opens();
      if (m.kept.wish && !m.kept.wish.asked && !m.walk.swap && probe.reply?.trim()) await thinks(probe);
      else {
        const day = dayLine(m.out.now());
        // the days are recorded in her first voice alone, and a time of day is nothing to be written in silence
        const known = !m.out.spoken() || m.mouth.recorded(day) || m.out.live.speaks;
        await m.mouth.speak(m.walk.swap || !known ? "t.woke" : day, { hold: 500 });
        goesOn();
      }
      await m.run.wait(520);
    },
    async bring(last) {
      const x = due;
      if (!x) return;
      let got = await m.run.keep(Promise.race([x.sent, Promise.resolve(undefined)]));
      if (!got && last) {
        void m.run.quiet(m.mouth.speak("g.still", { once: true }));
        got = await watch(x, LAST_MS);
        m.note();
      }
      if (!got || due !== x) return;
      over();
      scene.line.to({ think: 0 });
      scene.stage.to({ think: 0 });
      if (!got.ok) {
        m.note({ text: got.why }, 12_000);
        await m.mouth.speak(got.probe ? "g.unkept" : "s.fail", { hold: 600 });
        return;
      }
      await m.mouth.speak("s.here", { hold: 300 });
      await first.wake(got.probe);
    },
    get due() {
      return due !== null;
    },
    get back() {
      return due?.sent ?? Promise.resolve();
    },
    callBack() {
      m.sending?.abort();
      if (!due) return;
      over();
      m.note();
      scene.line.to({ think: 0 });
      scene.stage.to({ think: 0 });
    },
  };
  return first;
}

/** The simulated engine answered, not a model. */
export const isSimulated = (p: CandidateProbe): boolean => p.engine === "scripted";
