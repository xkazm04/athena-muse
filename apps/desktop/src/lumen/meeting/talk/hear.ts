// What follows from what the person said or typed. What a sentence means at this moment is decided in
// understand.ts, without a model; here it becomes an answer, a reply, a change, or a question for her mind.
// Nothing said here can ever sign anything: that needs a hand (signature.ts).

import { counts, expected, pictureOf, shorten, type Meaning } from "../understand";
import { before, type StepId } from "../kept";
import type { Expected } from "../types";
import { answerTo } from "./answers";
import { plainly, writes } from "./her";
import { isLetter } from "./letters";
import type { LineId, Meet, Question } from "./meet";
import { call, readName, sounds, tune, unspell } from "./names";
import { isTheirName } from "./signature";
import { t } from "../../locale/t";

export type FootAct = "back" | "later" | "decide" | "why" | "skip";

export interface Hearing {
  /** Something was said or typed, whole. */
  said(text: string, how?: { spoken?: boolean; sure?: number }): Promise<void>;
  /** The buttons at the foot, and the words that mean the same. */
  act(what: FootAct): void;
  /** They want to talk: the microphone opens, or what it needs is asked about first. The line that goes with it. */
  listen(): Promise<LineId | null>;
  /** Somebody began to speak. If she had asked nothing, she waits. */
  begins(): void;
  /** Nothing came of it. */
  nothing(): void;
  /** A question is open now: what was said just before it may be its answer. */
  open(): void;
  /** She waits for a reason: something that was said is being settled, or they asked for a moment. */
  readonly waits: boolean;
  /** What her ears should lean towards. */
  expected(q: Question): Expected;
  /** The meeting goes somewhere else. */
  reset(): void;
}

/** They said so in plain words ("I'll take Glass"), so it is kept without being shown first. */
const SAID_SO = 0.9;
/** What a key of a provider looks like. */
const KEY = /\bsk-[A-Za-z0-9_-]{16,}/;
export const holdsKey = (text: string): boolean => KEY.test(text);
/** An answer given while she was still asking counts for the question that opens now. */
const EARLY_MS = 6000;
/** "Give me a moment": after so long she goes on by herself. */
const PATIENCE_MS = 14_000;

export function createHearing(m: Meet): Hearing {
  let asides = 0;
  let asked_to_wait = false;
  let patience: ReturnType<typeof setTimeout> | undefined;
  let early: { text: string; at: number; spoken: boolean } | null = null;
  /** The question at which something was said once that is neither a name nor a wish. */
  let odd: Question | null = null;
  const wrong = new Set<string>();

  const goOn = () => {
    if (m.run.held && !asides && !asked_to_wait) m.run.free();
  };
  const isOpen = (q: Question) => m.asks.waiting && m.asks.now === q;
  /** "Hello", "thank you" and "that's nice" have an answer of their own; what is being tried may be kept then. */
  function politely(as: "hello" | "thanks" | "praise" | undefined): LineId | null {
    if (!as) return null;
    if (as === "praise") return m.asks.waiting && m.asks.now?.tried?.() ? "g.keep" : "g.praise";
    return as === "hello" ? "g.hello" : "g.thanks";
  }

  // ---------- things that can be said at any time ----------

  /** Her name for them was wrong, or changes. */
  async function rename(text: string, spoken: boolean, aside: boolean): Promise<void> {
    if (m.kept.name) wrong.add(m.kept.name);
    const said = readName(text);
    if (!said) return;
    const name = spoken ? (await sounds(m, said, wrong)).name : said;
    call(m, name);
    tune(m, name);
    await m.mouth.say("meet.new.name.fixed", { name }, "n.a", { aside, hold: 300, once: true });
  }

  /** What is on their mind was understood wrongly, or changes. What they signed with other words is called back,
   *  and they sign what they mean now. */
  async function rewish(text: string, aside: boolean): Promise<void> {
    const short = shorten(text);
    const { due } = m.first;
    m.first.callBack();
    m.work.drop();
    m.keep({ wish: { text, short, picture: pictureOf(text) } });
    m.note({ text: t("meet.wish.note", { wish: short }) }, 2600);
    if (m.asks.waiting && m.asks.now?.kind === "sign") return m.asks.answer({ kind: "changed" });
    const begun = await m.run.keep(m.work.begin());
    await m.mouth.speak(begun ? "n.go.l" : "n.a", { aside, hold: 200, once: true });
    if (due && m.walk.at !== "sign") m.walk.revisit("sign");
  }

  /** What takes more than a word: another mind has to be signed, and a download has a size. She remembers it, and the
   *  step takes it from there. True: it has to be asked about once more. */
  function remember(step: StepId, id: string): boolean {
    const engine = step === "engine" ? m.her.enginePick(id) : null;
    const hear = step === "hear" ? m.her.hearPick(id) : null;
    if (engine) m.wants.engine = engine;
    if (hear) m.wants.hear = hear;
    return m.kept.did.includes(step) && (engine ? m.her.picks.engine !== engine : hear !== null);
  }

  /** Several things in one breath: each part of her changes, one after the other, and is not asked about. */
  async function settle(set: Partial<Record<StepId, string>>, aside: boolean): Promise<void> {
    const q = !aside && m.asks.waiting ? m.asks.now : null;
    const once: StepId[] = [];
    let done = 0;
    for (const [step, id] of Object.entries(set) as [StepId, string][]) {
      if (q && step === q.step) continue;
      if (step === "engine" || (step === "hear" && !plainly(await m.run.keep(m.out.daemon.voice().catch(() => null)), id))) {
        if (remember(step, id)) once.push(step);
        continue;
      }
      m.her.set(step, id);
      if (step === "hear" && writes(id)) m.ears.close();
      done += 1;
      m.out.sound.pluck(0.2 + Math.random() * 0.6, 0.3);
      await m.run.nap(340);
    }
    const mine = q ? set[q.step] : undefined;
    if (q && mine !== undefined && isOpen(q)) return m.asks.answer({ kind: "pick", id: mine, by: "words" });
    if (done || !once.length) await m.mouth.speak(done > 1 ? "g.many" : done ? "g.one" : "n.a", { aside, hold: 300, once: true });
    if (once.length) return again(once);
    if (q && isOpen(q)) m.mouth.back();
  }

  /** These are asked about once more, and then the meeting goes on where it was. */
  function again(steps: readonly StepId[]): void {
    if (steps.includes("hear")) {
      m.her.reopen("hear");
      if (before("hear", m.kept.at)) m.keep({ at: "hear" });
    }
    if (steps.includes("engine")) m.walk.revisit("engine");
    else void m.walk.jump("hear");
  }

  /** They want to talk. What has to be downloaded for it is asked about first, with its size, and then she says
   *  nothing more about it here. */
  async function listen(): Promise<LineId | null> {
    const { ears } = m;
    if (ears.way === "ask") {
      m.walk.revisit("ears");
      return null;
    }
    if (ears.way === "language") return "a.language";
    if (ears.way === "never") return "ear.fail";
    const got = await m.run.keep(ears.open());
    if (got === "open") return ears.here ? "g.mic.on" : "ear.yes";
    return got === "refused" ? "ear.fail" : null;
  }

  // ---------- while a question is open ----------

  function pick(q: Question, id: string, sure: number, first: boolean): void {
    // what is chosen by seeing or hearing it is shown first, unless they said that they take it; and once more
    // when they ask for that
    if (q.show && (first || (q.tried?.() !== id && sure < SAID_SO))) return q.show(id);
    if (first || m.asks.closed(id)) return m.asks.offer(id);
    m.asks.answer({ kind: "pick", id, by: "words" });
  }

  /** Where any words are an answer, these are none: "I'm tired" is no name, and "you look like glass" no wish.
   *  Said once more it is meant, and the step reads it back: nobody has to find the words she waits for. */
  function neither(q: Question, text: string, x: Meaning, spoken: boolean): void | Promise<void> {
    if (odd === q && /[\p{L}\p{N}]/u.test(text)) return m.asks.answer({ kind: "text", text, spoken, meant: x });
    odd = q;
    return m.asks.reply((q.kind === "name" && q.no) || "g.huh");
  }

  async function answer(q: Question, text: string, x: Meaning, spoken: boolean): Promise<void> {
    const { asks, mouth } = m;
    if (q.words?.(text, x, spoken)) return;
    // where they hand over messages, something written that she cannot answer herself may be one of them
    const ponder = () => (q.theirs && !spoken ? asks.reply("g.huh") : m.mind.ponder(text));
    const tried = q.tried?.() ?? asks.offered;
    // she knows what they said, and it leaves open which one they mean
    const which: LineId = q.choices.length > 1 ? "g.which" : "g.huh";
    if ((x.kind === "yes" || x.kind === "next") && x.onward && mouth.left) return asks.resume();
    switch (x.kind) {
      case "pick":
        return pick(q, x.id, x.sure, x.first === true);
      case "keep":
        if (tried) return asks.answer({ kind: "pick", id: tried, by: "words" });
        if (q.yes) return asks.answer({ kind: "pick", id: q.yes, by: "words" });
        return asks.reply(which);
      case "yes":
        if (q.kind === "sign") return asks.reply(spoken ? "s.hand" : "s.how", 1400);
        if (tried) return asks.answer({ kind: "pick", id: tried, by: "words" });
        if (q.yes) return asks.answer({ kind: "pick", id: q.yes, by: "words" });
        return x.onward ? asks.resume() : asks.reply(which);
      case "no":
        if (q.kind === "sign") return asks.answer({ kind: "no" });
        if (q.choices.some((c) => c.id === "no")) return asks.answer({ kind: "pick", id: "no", by: "words" });
        return asks.reply(q.no ?? "g.huh");
      case "next":
      case "previous":
        if (q.step_) return q.step_(x.kind === "next" ? 1 : -1);
        if (!asks.offered) return asks.reply("g.huh");
        // the one she spoke of is not it
        asks.offer(null);
        return asks.reply("g.which");
      case "all":
        return q.all ? q.all() : asks.reply(which);
      case "decide":
      case "later":
      case "back":
        return act(x.kind);
      case "skip":
        if (x.all && m.walk.rest()) return;
        return act(m.view.getState().mode === "intro" ? "skip" : "later");
      case "repeat":
        return mouth.again();
      case "shorter":
        m.keep({ quick: true });
        return mouth.again();
      case "wait":
        asks.patient();
        return asks.reply("g.wait");
      case "hush":
        return mouth.cut();
      case "quiet":
        await asks.reply("g.quiet", 200);
        return m.sound(false);
      case "speak":
        m.sound(true);
        return mouth.again();
      case "deaf":
        m.ears.close();
        return asks.reply("g.mic.off");
      case "listen": {
        const line = await listen();
        return line ? asks.reply(line) : undefined;
      }
      case "go":
        if (x.step === q.step) return mouth.again();
        return m.walk.revisit(x.step);
      case "many":
        return settle(x.set, false);
      case "name":
        if (q.step === "name") return asks.answer({ kind: "text", text, spoken, meant: x });
        await rename(x.name, spoken, true);
        if (isOpen(q)) mouth.back();
        return;
      case "fix":
        if (x.what === "name") {
          if (q.step === "name") return asks.answer({ kind: "text", text: x.text, spoken });
          await rename(x.text, spoken, true);
        } else if (q.step === "wish") return asks.answer({ kind: "text", text: x.text, spoken });
        else await rewish(x.text, true);
        if (isOpen(q)) mouth.back();
        return;
      case "wish":
        if (q.step === "wish") return asks.answer({ kind: "text", text, spoken, meant: x });
        return ponder();
      case "ask": {
        // whoever cannot hear her, because she was quiet, hears her now
        if (x.about === "loud" && !m.view.getState().soundOn) {
          m.sound(true);
          return mouth.again();
        }
        const id = answerTo(m, x.about, q);
        if (id && id === q.line) return mouth.again();
        return id ? asks.reply(id, 1500) : ponder();
      }
      case "said": {
        const id = politely(x.as);
        if (id) return asks.reply(id);
        if (!q.free) return ponder();
        if (q.step === "name" || q.step === "wish") return neither(q, text, x, spoken);
        return asks.answer({ kind: "text", text, spoken, meant: x });
      }
      case "nothing":
        if (spoken) return;
        return q.free && (q.step === "name" || q.step === "wish") ? neither(q, text, x, spoken) : asks.reply("g.huh");
    }
  }

  // ---------- while she had asked nothing ----------

  /** What she was doing waits until this is settled, or until they say that she may go on. */
  async function aside(text: string, x: Meaning, spoken: boolean): Promise<void> {
    // "change the light", while she is still talking: she lets go of what she was saying
    if (x.kind === "go" && m.view.getState().mode === "talk") return m.walk.revisit(x.step);
    m.run.hold();
    clearTimeout(patience);
    asked_to_wait = false;
    asides += 1;
    const say = (id: LineId) => m.mouth.speak(id, { aside: true });
    await m.run.quiet(
      (async () => {
        switch (x.kind) {
          case "ask": {
            const id = answerTo(m, x.about, null);
            if (!id) return m.mind.ponder(text, true);
            await say(id);
            return m.run.nap(350);
          }
          case "name":
            m.mouth.drop();
            return rename(x.name, spoken, true);
          case "fix":
            m.mouth.drop();
            return x.what === "name" ? rename(x.text, spoken, true) : rewish(x.text, true);
          case "many":
            return settle(x.set, true);
          case "skip":
          case "next":
          case "hush":
            m.mouth.drop();
            return m.walk.hurry();
          case "shorter":
            m.keep({ quick: true });
            m.mouth.drop();
            await say("g.quick");
            return;
          case "wait":
            asked_to_wait = true;
            await say("g.wait");
            return;
          case "quiet":
            await say("g.quiet");
            return m.sound(false);
          case "speak":
            return m.sound(true);
          case "deaf":
            m.ears.close();
            await say("g.mic.off");
            return;
          case "listen": {
            const line = await listen();
            if (line) await say(line);
            return;
          }
          case "said":
            // a greeting is answered; anything else may be the answer to what she is about to ask
            if (politely(x.as)) await say(politely(x.as)!);
            else early = { text, at: performance.now(), spoken };
            return;
          case "wish":
          case "yes":
          case "no":
          case "pick":
          case "back":
          case "later":
          case "decide":
            // it may be the answer to what she is about to ask
            early = { text, at: performance.now(), spoken };
            return;
          default:
            return;
        }
      })(),
    );
    asides -= 1;
    if (asked_to_wait)
      patience = setTimeout(() => {
        if (!asked_to_wait) return;
        asked_to_wait = false;
        const back = m.run.held && !asides && !m.out.live.turn ? m.run.quiet(m.mouth.speak("g.go", { aside: true })) : Promise.resolve();
        void back.then(goOn);
      }, PATIENCE_MS);
    goOn();
  }

  /** What is typed can be seen on the line, too. A name is written there anyway, and what others wrote to them is
   *  nobody's business there. */
  const stands = (text: string, q: Question | null): boolean => !q || !(q.kind === "name" || q.theirs || (q.kind === "sign" && isTheirName(text, m.kept.name)));

  // ---------- the buttons ----------

  function act(what: FootAct): void {
    const { asks } = m;
    if (what === "skip") return void m.walk.skip();
    if (m.view.getState().blueprint) return m.walk.blueprint(false);
    const q = asks.now;
    if (!q || !asks.waiting) return;
    const can = asks.can;
    const reply = (id: LineId | undefined, rest?: number) => {
      if (id) void m.run.quiet(asks.reply(id, rest));
    };
    if (what === "back") return can.back ? asks.answer({ kind: "back" }) : void m.run.quiet(m.mouth.again());
    if (what === "later") return can.later ? asks.answer({ kind: "later" }) : reply(q.need ?? q.why, 1500);
    if (what === "decide") {
      const id = q.decides ?? q.suggested;
      if (can.decide && id !== undefined) return asks.answer({ kind: "pick", id, by: "her" });
      return reply(q.nobody ?? "g.huh");
    }
    reply(q.why, 1700);
  }

  const hearing: Hearing = {
    async said(raw, how = {}) {
      const text = raw.replace(/\s+/g, " ").trim();
      const spoken = how.spoken === true;
      if (!text) return;
      // a key that was pasted into the conversation is a key and nothing else: it is not remembered, not
      // understood, and never goes to an engine
      if (KEY.test(text)) {
        const deck = m.view.getState().hanging?.deck;
        if (deck?.kind === "key" && !deck.busy) m.asks.now?.on?.({ do: "save", key: KEY.exec(text)![0] });
        return;
      }
      m.mind.stir();
      const { line } = m.out.scene;
      line.run("warm", 0.9);
      if (!spoken) line.hit(m.out.page.size().w / 2, 5, 400);
      if (m.view.getState().blueprint) m.walk.blueprint(false);
      const x = m.out.read(text, m.asks.asked());
      const q = m.asks.waiting ? m.asks.now : null;
      if (!spoken && stands(text, q)) m.ears.typed(text);
      if (!q?.theirs || spoken) m.mind.heard(text);
      else if (q.letters && isLetter(text, x)) return q.letters([text]);
      if (!q) return aside(text, x, spoken);
      await m.run.quiet(answer(q, text, x, spoken));
    },
    act,
    listen,
    begins() {
      if (!m.asks.waiting) m.run.hold();
    },
    nothing: goOn,
    open() {
      const e = early;
      early = null;
      if (e && performance.now() - e.at < EARLY_MS) void hearing.said(e.text, { spoken: e.spoken });
    },
    get waits() {
      return asides > 0 || asked_to_wait;
    },
    expected(q) {
      const now = m.asks.asked();
      const x = expected(now);
      return { ...x, counts: (text) => counts(text, m.asks.asked()), ...(q.kind === "name" ? { person: true } : {}) };
    },
    reset() {
      clearTimeout(patience);
      asked_to_wait = false;
      early = null;
      odd = null;
      if (m.asks.now?.kind === "name") unspell(m);
    },
  };
  return hearing;
}
