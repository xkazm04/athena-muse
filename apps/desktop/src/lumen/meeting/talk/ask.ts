// One question at a time. She asks, the cards open on the word that names them, and any answer ends her
// sentence: a touch, a key, or the person's own words. A hand that rests on a card is told about it, and a
// long silence is met with one offer, twice at most in the whole meeting.

import { left, type ShortStep, type StepId } from "../kept";
import type { Asked } from "../understand";
import type { Box, SayEnd } from "../types";
import type { Deck, Foot, Invite } from "../view";
import { stepChoices } from "./choices";
import type { Answer, LineId, Meet, Question } from "./meet";
import type { SpeakHow } from "./speak";

/** A hand rests on a card this long before she says something about it. */
const HINT_AFTER_MS = 950;
/** Nobody has said or done anything for this long. */
const IDLE_AFTER_MS = 26_000;
/** The cards open by themselves when her sentence never reached the word that opens them. */
const OPEN_AFTER_MS = 6_000;
/** Answered this fast, a question was short; this slow, and she goes back to her own pace. */
const FAST_MS = 3_200;
const SLOW_MS = 9_000;
/** So many fast answers in a row, and she speaks shorter from then on. */
const FAST_IN_A_ROW = 3;

/** One card after the other. */
const CARD_STEP_MS = 75;

export interface Asks {
  ask(q: Question): Promise<Answer>;
  /** Hangs up a deck before there is a question about it: something is being worked on there. */
  hang(step: StepId, deck: Deck): void;
  answer(a: Answer): void;
  /** The question on the page; null between two of them. */
  readonly now: Question | null;
  /** It still waits for its answer. */
  readonly waiting: boolean;
  /** Its cards are here, and may be touched. */
  readonly open: boolean;
  /** What the person may do beside answering it. */
  readonly can: { back: boolean; later: boolean; decide: boolean };
  /** This card is there, and cannot be taken right now. */
  closed(id: string): boolean;
  /** The card under the hand. */
  readonly hand: string | null;

  /** The hand came onto a card, or left it; with `keys` it is the keyboard's place. A card that comes to lie
   *  under a resting hand is not meant by it, until the hand moves. */
  over(id: string | null, keys?: boolean): void;
  /** The hand has moved. */
  moved(): void;
  /** A card was touched, or its number was pressed. */
  press(id: string): void;
  /** The number keys: 1 is the first card. */
  pressNth(n: number): boolean;
  /** She says something about a card. */
  hint(id: string, now?: boolean): void;
  /** Their words named this card and did not take it: she tells them about it, and a yes takes it. Null: not that one. */
  offer(id: string | null): void;
  /** The card she has told them about like that. */
  readonly offered: string | null;
  /** The person is still speaking, and this is the card they mean. */
  near(id: string | null): void;

  /** Says a line in between, then comes back to the question. */
  reply(id: LineId, rest?: number, how?: Pick<SpeakHow, "sample">): Promise<void>;
  /** "Go on": what they spoke over, once more, then the question. Without that, the question itself. */
  resume(): Promise<void>;
  /** Another deck in the place of the one that hangs. */
  change(deck: Deck): void;
  /** The strips again: something they depend on has changed. */
  refresh(): void;
  /** How a sentence is to be understood right now. */
  asked(): Asked;
  /** After an answer: three fast ones in a row, and she says that she will be shorter. */
  pace(): Promise<void>;
  /** No more offers: the person said they need a moment. */
  patient(): void;
  /** Everything of the open question goes, at once. */
  drop(): void;
}

export function createAsks(m: Meet): Asks {
  const { scene, sound, page } = m.out;
  let cur: Question | null = null;
  let resolve: ((a: Answer) => void) | null = null;
  let openedAt = 0;
  let hand: string | null = null;
  /** What lies under the hand, meant or not, and whether it has moved since these cards came. */
  let under: string | null = null;
  let stirred = false;
  let felt: string | null = null;
  let offered: string | null = null;
  let hung = 0;
  let nudges = 0;
  let fast = 0;
  let told = false;
  let idleT: ReturnType<typeof setTimeout> | undefined;
  let hintT: ReturnType<typeof setTimeout> | undefined;
  const placed: ShortStep[] = [];

  const hanging = (patch: Partial<NonNullable<ReturnType<typeof m.view.getState>["hanging"]>>) => {
    const h = m.view.getState().hanging;
    if (h) m.view.setState({ hanging: { ...h, ...patch } });
  };
  /** The line bends over what the hand is on. Under the row of her forms it bends by itself, seat by seat. */
  const bend = (id: string, b: Box | null) => {
    if (!b || m.view.getState().hanging?.deck.kind === "seats") return;
    scene.line.bump(id, (b.left + b.right) / 2, (b.right - b.left) * 0.7, 6);
  };
  const cardsOf = (deck: Deck | null): string[] => {
    if (!deck) return [];
    if (deck.kind === "cards") return deck.cards.map((c) => c.id);
    if (deck.kind === "voices") return deck.voices.map((v) => v.id);
    if (deck.kind === "seats") return deck.forms.map((f) => f.id);
    return [];
  };
  const closed = (id: string): boolean => {
    const d = m.view.getState().hanging?.deck;
    return d?.kind === "cards" && !!d.cards.find((c) => c.id === id)?.closed;
  };

  // ---------- the strips ----------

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
  function foot(q: Question): void {
    const c = can(q);
    m.view.setState({
      foot: {
        ...c,
        why: !!q.why,
        skip: m.view.getState().mode === "intro",
        place: placeOf(q),
        invite: inviteOf(q),
      },
    });
    m.ears.expect(q);
  }

  // ---------- the cards ----------

  function open(q: Question): void {
    if (openedAt || !resolve || cur !== q) return;
    openedAt = performance.now();
    hanging({ at: "down" });
    // what hangs there has the room under the line
    if (q.deck) scene.line.to({ up: 1 });
    const ids = cardsOf(q.deck);
    ids.forEach((_, i) => m.run.later(m.out.calm() ? 0 : i * CARD_STEP_MS, () => sound.tick(0.35, 900 + i * 90)));
    foot(q);
    q.opened?.();
    // her eyes go to what she would take, and come back
    const mine = q.suggested && !hand && m.her.awake ? q.suggested : null;
    if (mine)
      m.run.later(220, () => {
        const b = page.box(mine);
        if (hand || cur !== q || !resolve || !b) return;
        scene.stage.look([(b.left + b.right) / 2, b.top + 60]);
        m.run.later(850, () => m.her.attend());
      });
    idle();
  }

  async function shut(id: string | null): Promise<void> {
    clearTimeout(idleT);
    clearTimeout(hintT);
    scene.line.flat();
    hand = null;
    felt = null;
    openedAt = 0;
    const deck = m.view.getState().hanging?.deck ?? null;
    m.view.setState({ foot: null });
    scene.line.to({ up: 0 });
    if (!deck) return;
    const b = id !== null ? page.box(id) : null;
    if (id !== null && cardsOf(deck).includes(id)) {
      hanging({ took: id, near: null });
      sound.pluck(0.35 + Math.random() * 0.3, 0.5);
      const { w } = page.size();
      scene.line.hit(b ? (b.left + b.right) / 2 : w / 2, 7, 60);
      await m.run.wait(330);
    }
    hanging({ at: "gone", near: null });
    await m.run.wait(300);
    m.view.setState({ hanging: null });
  }

  /** Words that were made now, with the question somewhere in them. */
  function tellAndAsk(q: Question, text: string, how: SpeakHow): Promise<SayEnd> {
    const from = q.from ?? 0;
    if (!from) open(q);
    return m.mouth.tell(text, { ...how, ...(from ? { word: (i: number) => i >= from && open(q) } : {}) });
  }

  // ---------- what she says by herself ----------

  /** Nobody has to hurry; and she offers only what this question allows. */
  function patience(q: Question): LineId {
    const { decide, later } = can(q);
    return q.idle ?? (decide ? "g.idle" : later ? "n.idle" : "g.wait");
  }

  function idle(): void {
    clearTimeout(idleT);
    idleT = setTimeout(() => {
      const q = cur;
      if (!q || !resolve) return;
      const busy = m.run.held || m.out.live.turn || m.mind.thinking || m.view.getState().blueprint;
      if (busy) return idle();
      if (m.mouth.busy || nudges > 1 || q.kind || page.field.text()) return;
      nudges += 1;
      void m.run.quiet(asks.reply(patience(q), 1400));
    }, IDLE_AFTER_MS);
  }

  function hintLater(id: string): void {
    clearTimeout(hintT);
    const line = cur?.hint?.(id);
    if (line && !m.mouth.had(line)) hintT = setTimeout(() => asks.hint(id), HINT_AFTER_MS);
  }

  /** Something is said while a question is open, then the question stands there again; unless what was said is a
   *  question of its own ("stays"). */
  async function between(say: () => Promise<unknown>, rest: number): Promise<void> {
    const q = cur;
    const mine = resolve;
    if ((await say()) === "stays") return;
    await m.run.wait(rest);
    if (cur === q && resolve === mine && resolve) m.mouth.back();
  }

  const asks: Asks = {
    async ask(q) {
      await m.run.gate();
      cur = q;
      openedAt = 0;
      hand = null;
      felt = null;
      offered = null;
      stirred = false;
      if (q.hung && q.deck && m.view.getState().hanging) hanging({ deck: q.deck, step: q.step, stirred: false });
      else {
        hung += 1;
        under = null;
        m.view.setState({ hanging: q.deck ? { n: hung, step: q.step, deck: q.deck, at: "up", took: null, near: null, stirred: false } : null });
      }
      m.view.setState({ about: q.about ?? null });
      foot(q);
      const wanted = m.run.keep(
        new Promise<Answer>((r) => {
          resolve = r;
        }),
      );
      wanted.catch(() => {});
      m.hear.open();
      const how = { question: true, ...(q.lead ? { lead: q.lead } : {}), ...(q.tag ? { tag: q.tag } : {}) };
      const quick = m.kept.quick && q.quick ? q.quick : q.line;
      const asking = q.text
        ? tellAndAsk(q, q.text, how)
        : quick
          ? m.mouth.speak(quick, { ...how, cue: (k) => k === 0 && open(q) })
          : Promise.resolve("done" as const);
      asking.then(
        () => {
          open(q);
          m.her.attend();
        },
        () => {},
      );
      const late = setTimeout(() => {
        if (cur === q && resolve && !openedAt && !m.mouth.busy) open(q);
      }, OPEN_AFTER_MS);
      let a: Answer;
      try {
        a = await wanted;
      } finally {
        clearTimeout(late);
      }
      const took = openedAt ? performance.now() - openedAt : 0;
      if ((a.kind === "pick" && a.by !== "her") || a.kind === "text") {
        if (took < FAST_MS) fast += 1;
        else if (took > SLOW_MS) fast = 0;
      }
      m.mouth.cut();
      await shut(a.kind === "pick" ? a.id : null);
      if (cur === q) cur = null;
      m.view.setState({ about: null });
      return a;
    },

    hang(step, deck) {
      hung += 1;
      m.view.setState({ hanging: { n: hung, step, deck, at: "down", took: null, near: null, stirred: false } });
      scene.line.to({ up: 1 });
    },

    answer(a) {
      if (!resolve || !cur) return;
      const r = resolve;
      resolve = null;
      offered = null;
      cur.answered?.(a);
      asks.near(null);
      r(a);
    },

    get now() {
      return cur;
    },
    get waiting() {
      return resolve !== null;
    },
    get open() {
      return openedAt > 0;
    },
    get hand() {
      return hand;
    },
    get offered() {
      return offered;
    },
    get can() {
      return cur && resolve ? can(cur) : { back: false, later: false, decide: false };
    },
    closed,

    over(id, keys = false) {
      under = id;
      if (!cur || !resolve || id === hand) return;
      if (id !== null && !stirred && !keys) return;
      if (hand !== null) scene.line.bump(hand, 0, 1, 0);
      hand = id;
      if (id !== null && offered !== null) {
        offered = null;
        asks.near(null);
        m.mouth.back();
      }
      clearTimeout(hintT);
      if (id !== null) bend(id, page.box(id));
      m.her.attend();
      cur.over?.(id);
      if (id !== null) hintLater(id);
    },

    moved() {
      if (stirred) return;
      stirred = true;
      hanging({ stirred: true });
      if (under !== null) asks.over(under);
    },

    press(id) {
      const q = cur;
      if (!q || !resolve) return;
      if (closed(id)) return asks.hint(id, true);
      if (q.press) return q.press(id);
      asks.answer({ kind: "pick", id, by: "hand" });
    },
    pressNth(n) {
      const h = m.view.getState().hanging;
      if (!h || !openedAt || (h.deck.kind === "cards" && !h.deck.keys)) return false;
      const id = cardsOf(h.deck)[n - 1];
      if (!id) return false;
      asks.press(id);
      return true;
    },

    hint(id, now) {
      const q = cur;
      const line = q?.hint?.(id);
      if (!q || !resolve || !line || (hand !== id && !now)) return;
      if ((m.mouth.busy || m.out.live.turn) && !now) {
        hintT = setTimeout(() => asks.hint(id), 400);
        return;
      }
      void m.run.quiet(asks.reply(line, 1500));
    },

    offer(id) {
      const q = cur;
      const open = id !== null && cardsOf(m.view.getState().hanging?.deck ?? null).includes(id) && !closed(id);
      offered = q && resolve && open ? id : null;
      asks.near(null);
      if (!q || !resolve || id === null) return;
      const means = q.hint?.(id);
      if (!open) {
        void m.run.quiet(asks.reply(means ?? "g.huh", 1500));
        return;
      }
      // what it means, and whether it is the one: from here on a yes takes it
      void m.run.quiet(
        between(async () => {
          if (means && (await m.mouth.speak(means, { once: true, hold: 160 })) !== "done") return "over";
          if (offered !== id) return "over";
          await m.mouth.speak("g.that", { once: true });
          return offered === id ? "stays" : "over";
        }, 1500),
      );
    },

    near(to) {
      // the card she asks about stands out until something else does
      const id = to ?? offered;
      if (id === felt) return;
      if (felt !== null) scene.line.bump(felt, 0, 1, 0);
      felt = id;
      if (id !== null && hand !== null) scene.line.bump(hand, 0, 1, 0);
      hanging({ near: id });
      if (id !== null) {
        bend(id, page.box(id));
        sound.tick(0.35, 1100);
      }
      // what is chosen by seeing it is seen while it is being said
      if (cur && resolve && (cur.step === "light" || cur.step === "form")) cur.over?.(id);
    },

    async reply(id, rest = 900, how = {}) {
      await between(() => m.mouth.speak(id, { ...how, once: true }), rest);
    },
    async resume() {
      if (!m.mouth.left) return m.mouth.again();
      await between(() => m.mouth.resume(), 1200);
    },

    change(deck) {
      hanging({ deck });
    },
    refresh() {
      if (cur && resolve) foot(cur);
    },

    asked() {
      const q = cur;
      const c = q && resolve ? can(q) : { back: false, later: false, decide: false };
      const step: StepId = q?.step ?? m.walk.at;
      const tried = q?.tried?.() ?? (q && resolve ? offered : null);
      return {
        step,
        choices: q && resolve ? q.choices : [],
        ...(tried ? { tried } : {}),
        ...(q?.suggested !== undefined ? { suggested: q.suggested } : {}),
        can: { back: c.back, later: c.later, skip: m.view.getState().mode === "intro", decide: c.decide },
        settled: [...(m.kept.name ? (["name"] as const) : []), ...(m.kept.wish ? (["wish"] as const) : []), ...m.kept.did],
        all: stepChoices(),
        now: m.her.manner() ? { manner: m.her.manner()! } : {},
      };
    },
    async pace() {
      if (m.kept.quick || told || fast < FAST_IN_A_ROW) return;
      told = true;
      m.keep({ quick: true });
      await m.mouth.speak("g.quick", { hold: 250 });
    },
    patient() {
      nudges = 9;
    },
    drop() {
      clearTimeout(idleT);
      clearTimeout(hintT);
      cur = null;
      resolve = null;
      openedAt = 0;
      hand = null;
      felt = null;
      scene.line.flat();
      scene.line.to({ up: 0 });
      m.view.setState({ hanging: null, foot: null, about: null });
    },
  };
  return asks;
}
