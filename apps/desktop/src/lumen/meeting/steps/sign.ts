// The first thing she ever sends. It is the person's own sentence, it lies on the page whole, with everything
// that goes with it in the daemon's own words, and it goes out when they sign it. The engine becomes hers only
// when an answer has come back; when none does, the reason stands there and nothing has changed.

import type { CandidateProbe, EngineId } from "../../../lib/contract";
import { wholeUsdOf } from "../../locale/format";
import { worded, wordsOf } from "../../locale/said";
import { t } from "../../locale/t";
import type { CardView, Row } from "../view";
import type { Sent } from "../talk/first";
import type { Meet, StepEnd } from "../talk/meet";
import { engineName } from "../talk/mind";
import type { Paper } from "../talk/signature";
import { choicesOf } from "./common";

/** What goes out: what is on their mind, or, when that waits, a first word to her. */
const firstWords = (m: Meet): string => m.kept.wish?.text ?? t("meet.paper.wake");

/** The person's words in front, and with them all that goes along: the instruction, and, when a program wants
 *  the words wrapped in marks of its own, how they stand in it. */
function rowsOf(m: Meet, p: CandidateProbe, text: string): Row[] {
  const engine = engineName(p.engine);
  const sent = worded(p.sent);
  const wrapped = sent.text.trim() === text.trim() ? "" : t("meet.paper.wrapped", { text: sent.text });
  // with this signature she thinks there, and begins on what is on their mind (talk/work.ts)
  const cap = m.cap && (p.engine === "claude_api" || p.engine === "openai_api") ? wholeUsdOf(m.cap) : "";
  // where a service of ours stands between, what it keeps is said here too, before anything goes
  const from = `meet.paper.from.${m.kept.wish && !m.work.page ? "wish" : "words"}${cap ? ".cap" : sent.kept ? ".kept" : ""}` as const;
  return [
    { term: t("meet.paper.whole"), text: t("meet.wish.quoted", { text }), long: true },
    { term: t("meet.paper.with"), text: [sent.framing, wrapped].filter(Boolean).join("\n\n"), long: true, fine: true, short: t("meet.paper.with.words") },
    { term: t("meet.paper.to"), text: sent.to },
    { term: t("meet.paper.back"), text: t("meet.paper.back.words") },
    { term: t("meet.paper.cost"), text: sent.cost },
    { term: t("meet.paper.from"), text: t(from, { engine, cap }), then: true },
  ];
}

/** Everything that goes out with these words, whole, in the daemon's own words. Or why it cannot. */
async function paperOf(m: Meet, engine: EngineId, text: string): Promise<Paper> {
  const { daemon } = m.out;
  try {
    const p = await daemon.preview(engine, text, m.model);
    return { rows: rowsOf(m, p, text), problem: p.ok ? "" : (wordsOf(p, "error") ?? "") };
  } catch (e) {
    return { rows: null, problem: daemon.why(e) };
  }
}

/** What goes out, and to whom. */
interface Letter {
  engine: EngineId;
  text: string;
}
const BACK: Sent = { ok: false, why: "", back: true };

/** Why there is no mind yet, and what now: once more, another engine, or on without one. */
async function failed(m: Meet, got: Extract<Sent, { ok: false }>): Promise<"again" | "other" | "later"> {
  m.out.scene.stage.to({ think: 0 });
  m.out.scene.line.to({ think: 0, sign: 0 });
  m.places.go("ask");
  const cards: CardView[] = [
    {
      id: "again",
      score: "again",
      title: got.held ? t("meet.fail.anyway") : t("meet.fail.again"),
      sub: got.probe ? t("meet.fail.again.here") : t("meet.fail.again.sub"),
      suggested: true,
    },
    { id: "other", score: "other", title: t("meet.fail.other"), sub: t("meet.fail.other.sub") },
    { id: "later", score: "rest", title: t("meet.fail.later"), sub: m.walk.swap ? t("meet.fail.later.keep") : t("meet.fail.later.sub") },
  ];
  m.note({ text: got.why });
  const a = await m.asks.ask({
    step: "sign",
    line: got.probe ? "g.unkept" : "s.fail",
    why: "y.s",
    about: "mind",
    deck: { kind: "cards", cards, keys: true },
    choices: choicesOf(cards),
    suggested: "again",
    yes: "again",
    can: { back: false, later: false },
    need: "e.need",
  });
  m.note();
  return a.kind === "pick" && (a.id === "other" || a.id === "later") ? a.id : "again";
}

export const sign = (m: Meet) => {
  const { daemon } = m.out;
  /** An answer that came while the engine could not be made hers. Nobody asks for it, or pays for it, twice. */
  let here: { letter: Letter; probe: CandidateProbe } | null = null;

  /** The engine is hers from now on, and what came back is what she thinks. */
  async function take(letter: Letter, probe: CandidateProbe, insist: boolean): Promise<Sent> {
    here = { letter, probe };
    try {
      // the showcase's own engine is in force already, and nobody may choose it for keeps
      if (letter.engine !== "scripted") await daemon.choose(letter.engine, { model: m.model, insist });
    } catch (e) {
      return { ok: false, why: daemon.why(e), held: daemon.is(e, "switch_held"), probe };
    }
    here = null;
    return { ok: true, probe };
  }

  /** Sends exactly what lay on the paper. */
  async function send(letter: Letter): Promise<Sent> {
    // one first message at a time: an older one that is still out is called back
    m.sending?.abort();
    const stop = new AbortController();
    m.sending = stop;
    try {
      const probe = await daemon.send(letter.engine, letter.text, m.model, stop.signal);
      if (stop.signal.aborted) return BACK;
      return probe.ok ? await take(letter, probe, false) : { ok: false, why: wordsOf(probe, "error") ?? "" };
    } catch (e) {
      return stop.signal.aborted ? BACK : { ok: false, why: daemon.why(e) };
    } finally {
      if (m.sending === stop) m.sending = null;
    }
  }

  return async (): Promise<StepEnd> => {
    if (!m.engine) return { to: "engine" };
    // she has a mind, and no other one is being tried; or her first message is on its way with these very words
    if (!m.walk.swap && (m.her.awake || m.first.due)) return;
    m.view.setState({ mode: "talk", big: false, met: true });
    for (;;) {
      const letter: Letter = { engine: m.engine, text: firstWords(m) };
      let got: Sent | "later";
      if (here?.letter.engine === letter.engine && here.letter.text === letter.text) got = await m.run.keep(take(letter, here.probe, false));
      else {
        const later = paperOf(m, letter.engine, letter.text);
        // she can begin to speak of it before it lies there whole
        const paper = await m.run.keep(Promise.race([later, m.run.real(250).then(() => null)]));
        const a = await m.pen.sign({
          step: "sign",
          line: !m.kept.wish ? "s.q.l" : m.kept.wish.card ? "s.q.c" : "s.q",
          why: "y.s",
          about: "mind",
          paper,
          later,
          no: t("meet.paper.no"),
        });
        if (a.kind === "back") return "back";
        if (a.kind === "changed") {
          // they put it in other words: what they sign is what they mean now
          await m.mouth.speak("n.a", { hold: 200, once: true });
          continue;
        }
        if (a.kind !== "signed") {
          await m.mouth.speak(m.walk.swap ? "s.no" : "s.asleep", { hold: 300 });
          return;
        }
        got = await m.first.wait(send(letter));
      }
      while (got !== "later" && !got.ok && !got.back) {
        const next = await failed(m, got);
        if (next === "other") return m.walk.swap ? "back" : { to: "engine" };
        if (next === "later") {
          if (!m.walk.swap) await m.mouth.speak("g.later", { hold: 200 });
          return;
        }
        // a new message is a new signature. An answer that is here needs neither
        if (!got.probe) break;
        got = await m.run.keep(take(letter, got.probe, got.held === true));
      }
      if (got === "later") return m.places.go("ask");
      if (got.ok) return m.first.wake(got.probe);
    }
  };
};
