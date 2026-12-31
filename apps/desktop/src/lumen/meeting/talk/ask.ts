// The questions of the first meeting. How one is asked, answered and come back to is the same in every talk of hers
// (lumen/talk/asks.ts); here is what this one shows for it, what stands at the foot, and what a sentence is held against.

import { left, type ShortStep, type StepId } from "../kept";
import type { Asked } from "../understand";
import { createAsks as createAny, type Asks as Any } from "../../talk/asks";
import type { Deck, Foot, Hanging, Invite } from "../view";
import { stepChoices } from "./choices";
import type { Answer, LineId, Meet, Question } from "./meet";

/** Answered this fast, a question was short; this slow, and she goes back to her own pace. */
const FAST_MS = 3_200;
const SLOW_MS = 9_000;
/** So many fast answers in a row, and she speaks shorter from then on. */
const FAST_IN_A_ROW = 3;

export interface Asks extends Omit<Any<Question, Deck, Answer, LineId>, "ask"> {
  ask(q: Question): Promise<Answer>;
  /** How a sentence is to be understood right now. */
  asked(): Asked;
  /** After an answer: three fast ones in a row, and she says that she will be shorter. */
  pace(): Promise<void>;
}

export function createAsks(m: Meet): Asks {
  const { scene, sound, page } = m.out;
  let fast = 0;
  let told = false;
  const placed: ShortStep[] = [];

  function placeOf(q: Question): Foot["place"] {
    if (!q.counted) return null;
    const step = q.step as ShortStep;
    if (!placed.includes(step)) placed.push(step);
    const more = left(m.kept, (s) => m.her.can(s)).filter((s) => !placed.includes(s)).length;
    const of = placed.length + more;
    return of > 1 ? { step, n: placed.indexOf(step) + 1, of } : null;
  }
  function inviteOf(q: Question): Invite {
    if (q.kind === "sign") return "about";
    const ears = m.view.getState().ears.at;
    if (ears === "open") return "sayOrType";
    if (ears === "coming") return "earsComing";
    return q.kind === "name" ? "name" : (q.invite ?? "answer");
  }
  const can = (q: Question) => ({
    back: q.can?.back ?? true,
    // an answer that is asked again stays as it was until there is a new one. Her first thought is no such answer
    later: (q.can?.later ?? true) && (!m.walk.again || q.step === "sign"),
    decide: (q.can?.decide ?? true) && (q.decides ?? q.suggested) !== undefined,
  });

  const any = createAny<LineId, Deck, Answer, Question>({
    run: m.run,
    mouth: m.mouth,
    line: scene.line,
    sound,
    calm: m.out.calm,
    width: () => page.size().w,
    box: page.box,
    hanging: () => m.view.getState().hanging,
    hang: (now) => m.view.setState({ hanging: now as Hanging | null }),
    cards(deck) {
      if (deck.kind === "cards") return deck.cards.map((c) => c.id);
      if (deck.kind === "makers") return [...deck.makers, ...deck.more].map((c) => c.id);
      if (deck.kind === "voices") return deck.voices.map((v) => v.id);
      return deck.kind === "seats" ? deck.forms.map((f) => f.id) : [];
    },
    closed: (deck, id) => (deck.kind === "cards" ? deck.cards : deck.kind === "makers" ? [...deck.makers, ...deck.more] : []).some((c) => c.id === id && c.closed),
    numbered: (deck) => deck.kind !== "cards" || !!deck.keys,
    // under the row of her forms it bends by itself, seat by seat
    bends: (deck) => deck?.kind === "seats",
    can,
    foot(q) {
      if (!q) return m.view.setState({ foot: null });
      m.view.setState({ foot: { ...can(q), why: !!q.why, skip: m.view.getState().mode === "intro", place: placeOf(q), invite: inviteOf(q) } });
      m.ears.expect(q);
    },
    about: (q) => m.view.setState({ about: q?.about ?? null }),
    picked: (id) => ({ kind: "pick", id, by: "hand" }),
    took: (a) => (a.kind === "pick" ? a.id : null),
    asking: () => m.hear.open(),
    busy: () => m.out.live.turn || m.mind.thinking || m.view.getState().blueprint,
    talks: () => m.out.live.turn,
    writes: () => !!page.field.text(),
    quick: () => m.kept.quick,
    get looks() {
      return m.her.awake ? scene.stage.look : undefined;
    },
    attend: () => m.her.attend(),
    seen: (q) => q.step === "light" || q.step === "form",
    // nobody has to hurry; and she offers only what this question allows
    patience: ({ decide, later }) => (decide ? "g.idle" : later ? "n.idle" : "g.wait"),
    huh: "g.huh",
    that: () => "g.that",
  });

  return Object.defineProperties({} as Asks, {
    ...Object.getOwnPropertyDescriptors(any),
    ...Object.getOwnPropertyDescriptors({
      async ask(q: Question): Promise<Answer> {
        const { answer, took } = await any.ask(q);
        if ((answer.kind === "pick" && answer.by !== "her") || answer.kind === "text") {
          if (took < FAST_MS) fast += 1;
          else if (took > SLOW_MS) fast = 0;
        }
        return answer;
      },
      asked(): Asked {
        const q = any.now;
        const step: StepId = q?.step ?? m.walk.at;
        const c = any.can;
        const tried = q?.tried?.() ?? (q && any.waiting ? any.offered : null);
        return {
          step,
          choices: q && any.waiting ? q.choices : [],
          ...(tried ? { tried } : {}),
          ...(q?.suggested !== undefined ? { suggested: q.suggested } : {}),
          can: { back: c.back, later: c.later, skip: m.view.getState().mode === "intro", decide: c.decide },
          settled: [...(m.kept.name ? (["name"] as const) : []), ...m.kept.did],
          all: stepChoices(),
          now: m.her.manner() ? { manner: m.her.manner()! } : {},
        };
      },
      async pace(): Promise<void> {
        if (m.kept.quick || told || fast < FAST_IN_A_ROW) return;
        told = true;
        m.keep({ quick: true });
        await m.mouth.speak("g.quick", { hold: 250 });
      },
    }),
  });
}
