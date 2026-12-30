// Her thoughts. Nothing is asked of an engine before the first message is signed; after that, whatever the
// person says that no prepared line answers goes to the engine they chose, once, and stands on the page with
// who wrote it and how long it took.
//
// She does not stop the conversation to think. An answer that comes quickly is given at once; a slow one is
// brought at the next quiet moment. One thought at a time: a newer question ends the older one.

import { MEETING_ABOUT_MAX, MEETING_TEXT_MAX, type EngineId, type MeetingAnswer, type MeetingKind } from "../../../lib/contract";
import { seenFor } from "../../athenas/known";
import { t, type MessageKey } from "../../locale/t";
import type { LineId, Meet } from "./meet";
import { enginePickOf } from "./her";

export interface Thought {
  readonly kind: MeetingKind;
  readonly text: string;
  /** Set once it is over. */
  over: "done" | "limit" | "failed" | "dropped" | null;
  answer: MeetingAnswer | null;
  /** The reason, in the reader's words. */
  why: string;
  /** Somebody waits for it right now. Otherwise it is brought at a quiet moment. */
  inline: boolean;
  readonly since: number;
  readonly end: Promise<void>;
}

export interface Mind {
  /** She has one, and it is awake. */
  readonly can: boolean;
  /** Something is being thought about. */
  readonly thinking: boolean;
  /** An answer to what was said: at once, or later. */
  ponder(text: string, aside?: boolean): Promise<void>;
  /** She says `line` to what she was told, and one thing about it, if that comes while she is still on it. What
   *  happens on the page with the line begins at its mark, or after it at the latest (`cue`). */
  follow(text: string, line: LineId, cue: () => void): Promise<void>;
  /** Everything that came in the meantime, before the next question. */
  bringAll(): Promise<void>;
  /** The questions still on their way, for a moment longer: the meeting is about to end. */
  wind(ms: number): Promise<void>;
  /** What was said, so that she knows it with the next thought. It is never stored. */
  heard(text: string): void;
  /** She says this line at the next quiet moment. */
  soon(id: LineId): void;
  /** Somebody spoke, typed or touched: it is not quiet right now. */
  stir(): void;
  stop(): void;
  clear(): void;
  dispose(): void;
}

/** It answers this fast, or she says that she is thinking. */
const AT_ONCE_MS = 1500;
/** What she has to say about something she was told is waited for this long. */
const FOLLOW_MS = 1600;
const QUIET_MS = 1200;
const BEAT_MS = 250;
/** So much of what somebody said is quoted for her: the end of a long text is less than what was said last. */
const QUOTED = 260;
const some = (s: string) => (s.length > QUOTED ? `${s.slice(0, QUOTED).trimEnd()}…` : s);
/** Held for so many beats with nobody speaking: whoever held her has gone. */
const NOBODY_BEATS = 8;

/** The name of an engine on the page. */
export function engineName(id: EngineId): string {
  const pick = enginePickOf(id);
  if (id === "openai_api") return t("meet.engine.key.openai");
  if (id === "claude_api") return t("meet.engine.claude");
  if (id === "scripted") return t("meet.engine.simulated.name");
  if (id === "athena_trial") return t("meet.engine.invite.name");
  if (id === "local") return t("meet.engine.local.name");
  return pick ? t(`meet.engine.${pick}` as MessageKey) : id;
}

/** "Written by Claude just now". */
export function wroteTag(a: { engine: EngineId; simulated: boolean }): string {
  return a.simulated ? t("meet.wrote.simulated") : t("meet.wrote", { engine: engineName(a.engine) });
}

export function createMind(m: Meet): Mind {
  const { scene, live, daemon, page } = m.out;
  let job: Thought | null = null;
  let ctl: AbortController | null = null;
  let pondering = 0;
  let turns = 0;
  let still = performance.now();
  let stuck = 0;
  const late: Thought[] = [];
  const lines: LineId[] = [];
  const talk: { you: string; her: string }[] = [];

  const can = () => m.engine !== null && m.her.awake;

  function shows(on: boolean): void {
    scene.line.to({ think: on ? 0.8 : 0 });
    scene.stage.to({ think: on ? 0.6 : 0 });
    live.think(on);
    if (!on) m.her.busy("mind", "");
  }

  /** What she knows of the meeting when she thinks; it goes out with the question. The daemon adds what it
   *  keeps itself: the person's name, and the language. */
  function about(): string {
    const { kept, her } = m;
    const { picks } = her;
    const said = talk.slice(-2).map((x) => (x.her ? `They said: "${some(x.you)}" You answered: "${some(x.her)}"` : `They said: "${some(x.you)}"`));
    return [
      kept.at === "summary" || kept.at === "next" ? "The setup is almost done." : "You are asking short questions about how you should be.",
      kept.wish ? `First on your list for them: "${some(kept.wish.text)}"` : "They have not named anything for you to work on yet.",
      m.work.about(),
      kept.wish?.asked && `You asked them about it: "${some(kept.wish.asked)}" ${kept.wish.told ? `They answered: "${some(kept.wish.told)}"` : "They have not answered that yet."}`,
      picks.form && kept.at !== "form" && `They see you as ${seenFor(picks.form)}.`,
      picks.manner && `They like it ${["plain", "even", "kind"][Number(picks.manner[0])]} and ${["short", "balanced", "full"][Number(picks.manner[1])]}.`,
      ...said,
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, MEETING_ABOUT_MAX);
  }

  function think(text: string, kind: MeetingKind): Thought {
    stop();
    let ended = () => {};
    const mine: Thought = {
      kind,
      text,
      over: null,
      answer: null,
      why: "",
      inline: false,
      since: performance.now(),
      end: new Promise<void>((r) => {
        ended = r;
      }),
    };
    job = mine;
    const c = new AbortController();
    ctl = c;
    shows(true);
    const over = (how: NonNullable<Thought["over"]>) => {
      if (mine.over) return;
      mine.over = how;
      if (job === mine) {
        job = null;
        ctl = null;
        shows(false);
      }
      if (!mine.inline && how !== "dropped") late.push(mine);
      ended();
    };
    c.signal.addEventListener("abort", () => over("dropped"));
    daemon.ask({ text: text.slice(0, MEETING_TEXT_MAX), kind, about: about() }, c.signal).then(
      (a) => {
        mine.answer = a;
        if (!mine.over) {
          const x = talk[talk.length - 1];
          if (x && x.you === text) x.her = a.text;
        }
        over("done");
      },
      (e: unknown) => {
        mine.why = daemon.why(e);
        over(daemon.limit(e) ? "limit" : "failed");
      },
    );
    return mine;
  }

  function stop(): void {
    ctl?.abort();
    ctl = null;
    job = null;
  }

  async function bring(x: Thought): Promise<void> {
    const q = m.asks.waiting ? m.asks.now : null;
    if (x.over === "done" && x.answer) {
      await m.mouth.speak(x.kind === "question" ? "g.about" : "g.about.s", { hold: 60, once: true });
      await m.mouth.tell(x.answer.text, { tag: wroteTag(x.answer), once: true });
    } else if (x.kind === "question") {
      m.note({ text: x.why }, 9000);
      await m.mouth.speak(x.over === "limit" ? "g.limit" : "g.nomind", { once: true });
    } else return;
    await m.run.wait(900);
    if (q && m.asks.now === q && m.asks.waiting) m.mouth.back();
  }

  async function ponder(text: string, aside: boolean): Promise<void> {
    const say = async (id: LineId) => {
      if (!aside) return m.asks.reply(id);
      await m.mouth.speak(id, { aside: true });
      await m.run.nap(300);
    };
    if (!can()) return say(m.engine ? "a.none" : "g.mind");
    const q = m.asks.now;
    const gone = () => !aside && (m.asks.now !== q || !m.asks.waiting);
    const x = think(text, "question");
    x.inline = true;
    await m.run.keep(Promise.race([x.end, m.run.nap(AT_ONCE_MS)]));
    if (!x.over && !gone()) await m.mouth.speak(turns++ % 2 ? "g.think.2" : "g.think", { aside, once: true });
    if (!x.over) {
      x.inline = false;
      if (!aside && !gone()) m.mouth.back();
      return;
    }
    if (x.over === "dropped") return;
    if (gone()) {
      late.push(x);
      return;
    }
    if (x.over !== "done" || !x.answer) {
      m.note({ text: x.why }, 9000);
      return say(x.over === "limit" ? "g.limit" : "g.nomind");
    }
    await m.mouth.tell(x.answer.text, { tag: wroteTag(x.answer), aside, once: true });
    await (aside ? m.run.nap(900) : m.run.wait(900));
    if (!aside && !gone()) m.mouth.back();
  }

  /** A question is open, nobody speaks or types, and it has been quiet for a moment. */
  const calm = () =>
    m.asks.waiting &&
    m.asks.open &&
    !m.asks.now?.kind &&
    !m.mouth.busy &&
    !m.view.getState().blueprint &&
    !m.run.held &&
    !page.field.text() &&
    !live.turn &&
    !pondering &&
    performance.now() - Math.max(still, m.mouth.silent) > QUIET_MS;

  const beat = setInterval(() => {
    // she never waits for a voice that is not there
    if (m.run.held && !m.hear.waits && !live.turn && !m.mouth.busy) {
      stuck += 1;
      if (stuck > NOBODY_BEATS) {
        stuck = 0;
        m.run.free();
      }
    } else stuck = 0;
    if (job) m.her.busy("mind", t("meet.label.thinking", { n: Math.floor((performance.now() - job.since) / 1000) }));
    if (!calm()) return;
    const line = lines.shift();
    if (line) void m.run.quiet(m.asks.reply(line, 1600));
    else if (late.length) void m.run.quiet(bring(late.shift()!));
  }, BEAT_MS);

  return {
    get can() {
      return can();
    },
    get thinking() {
      return job !== null;
    },
    async ponder(text, aside = false) {
      pondering += 1;
      try {
        await ponder(text, aside);
      } finally {
        pondering -= 1;
      }
    },
    async follow(text, line, cue) {
      const x = can() ? think(text, "said") : null;
      if (x) x.inline = true;
      await m.mouth.speak(line, { hold: 320, cue });
      cue();
      if (!x) return;
      await m.run.keep(Promise.race([x.end, m.run.real(FOLLOW_MS)]));
      x.inline = false;
      if (x.over === "done" && x.answer) await m.mouth.tell(x.answer.text, { tag: wroteTag(x.answer), hold: 700 });
    },
    async bringAll() {
      while (m.her.awake && late.length) await bring(late.shift()!);
    },
    async wind(ms) {
      const x = job;
      if (x && x.kind === "question") {
        await m.mouth.speak("g.still");
        await m.run.keep(Promise.race([x.end, m.run.real(ms)]));
      }
      for (const y of late.splice(0)) if (y.kind === "question") await bring(y);
      // no quiet moment comes after this one, and nothing is asked that a microphone would be for
      for (const line of lines.splice(0)) if (!line.startsWith("ear.")) await m.mouth.speak(line, { hold: 320 });
      stop();
    },
    heard(text) {
      talk.push({ you: text.slice(0, 200), her: "" });
      if (talk.length > 6) talk.shift();
    },
    soon(id) {
      if (!lines.includes(id)) lines.push(id);
    },
    stir() {
      still = performance.now();
    },
    stop,
    clear() {
      stop();
      late.length = 0;
      talk.length = 0;
      lines.length = 0;
    },
    dispose() {
      clearInterval(beat);
      stop();
    },
  };
}
