// One question at a time. She asks, the cards open on the word that names them, and any answer ends her
// sentence: a touch, a key, or the person's own words. A hand that rests on a card is told about it, and a
// long silence is met with one offer, twice at most in the whole talk.
//
// What a question is about, what hangs from the line for it and what stands at the foot is the host's: the first
// meeting has its own (meeting/talk/ask.ts), and every other place takes the ones of play.ts.

import type { Box, Line, SayEnd, Sound } from "../meeting/types";
import type { Mouth, SpeakHow } from "./mouth";
import type { Run } from "./run";
import type { HangingOf } from "./view";

/** A hand rests on a card this long before she says something about it. */
const HINT_AFTER_MS = 950;
/** Nobody has said or done anything for this long. */
const IDLE_AFTER_MS = 26_000;
/** The cards open by themselves when her sentence never reached the word that opens them. */
const OPEN_AFTER_MS = 6_000;
/** One card after the other. */
const CARD_STEP_MS = 75;

/** What the person may do beside answering. */
export interface Can {
  back: boolean;
  later: boolean;
  decide: boolean;
}

/** What has to be known of a question to put it. */
export interface Askable<L, D, A> {
  step: string;
  /** What she asks with, and the short form for quick people. */
  line?: L;
  quick?: L;
  /** Words nobody recorded, in place of the line. */
  text?: string;
  /** It can be answered from this word of the text on; from its first when omitted. */
  from?: number;
  /** Small, under her words. */
  tag?: string;
  deck: D | null;
  /** Its deck hangs there already (`Asks.hang`). */
  hung?: boolean;
  suggested?: string;
  lead?: number;
  /** It is waited for in patience: she does not nudge. */
  kind?: string;
  press?(id: string): void;
  over?(id: string | null): void;
  hint?(id: string): L | null;
  idle?: L;
  opened?(): void;
  answered?(a: A): void;
}

export interface AskHost<L extends string, D, A, Q> {
  readonly run: Run;
  readonly mouth: Pick<Mouth<L>, "speak" | "tell" | "back" | "cut" | "had" | "busy" | "left" | "again" | "resume">;
  readonly line: Pick<Line, "to" | "hit" | "bump" | "flat">;
  readonly sound: Pick<Sound, "tick" | "pluck">;
  calm(): boolean;
  width(): number;
  /** Where a card hangs right now, or null. */
  box(card: string): Box | null;

  hanging(): HangingOf<D> | null;
  hang(now: HangingOf<D> | null): void;
  /** The cards of a deck, in the order in which they are counted. */
  cards(deck: D): readonly string[];
  closed(deck: D, id: string): boolean;
  /** Its cards are chosen by number keys. */
  numbered(deck: D): boolean;
  /** It bends the line by itself. */
  bends?(deck: D | null): boolean;
  can(q: Q): Can;
  /** What stands at the foot while this is asked; null: nothing. */
  foot(q: Q | null, can?: Can): void;
  about(q: Q | null): void;

  picked(id: string): A;
  /** The card that was taken with it, or null. */
  took(a: A): string | null;
  /** A question was put: what was said just before it may be its answer. */
  asking(): void;
  /** Something else goes on, and no offer is made. */
  busy(): boolean;
  /** The person is speaking. */
  talks(): boolean;
  /** Something stands in their field. */
  writes(): boolean;
  quick(): boolean;
  /** She looks there, and back at the person. */
  readonly looks?: (at: readonly [number, number]) => void;
  attend(): void;
  /** What is chosen by seeing it is seen while it is being named. */
  seen(q: Q): boolean;

  /** What she offers into a long silence, "what is that?", and "this one?". */
  patience(can: Can): L;
  readonly huh: L;
  that(id: string): L;
}

export interface Asks<Q, D, A, L> {
  ask(q: Q): Promise<{ answer: A; /** How long its cards were there. */ took: number }>;
  /** Hangs up a deck before there is a question about it: something is being worked on there. */
  hang(step: string, deck: D): void;
  answer(a: A): void;
  /** The question on the page; null between two of them. */
  readonly now: Q | null;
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
  reply(id: L, rest?: number, how?: Pick<SpeakHow, "sample">): Promise<void>;
  /** "Go on": what they spoke over, once more, then the question. Without that, the question itself. */
  resume(): Promise<void>;
  /** Another deck in the place of the one that hangs. */
  change(deck: D): void;
  /** The strips again: something they depend on has changed. */
  refresh(): void;
  /** No more offers: the person said they need a moment. */
  patient(): void;
  /** Everything of the open question goes, at once. */
  drop(): void;
}

export function createAsks<L extends string, D, A extends { kind: string }, Q extends Askable<L, D, A>>(h: AskHost<L, D, A, Q>): Asks<Q, D, A, L> {
  const { run, mouth, line, sound } = h;
  let cur: Q | null = null;
  let resolve: ((a: A) => void) | null = null;
  let openedAt = 0;
  let hand: string | null = null;
  /** What lies under the hand, meant or not, and whether it has moved since these cards came. */
  let under: string | null = null;
  let stirred = false;
  let felt: string | null = null;
  let offered: string | null = null;
  let hung = 0;
  let nudges = 0;
  let idleT: ReturnType<typeof setTimeout> | undefined;
  let hintT: ReturnType<typeof setTimeout> | undefined;

  const hanging = (patch: Partial<HangingOf<D>>) => {
    const now = h.hanging();
    if (now) h.hang({ ...now, ...patch });
  };
  /** The line bends over what the hand is on, unless what hangs there bends it by itself. */
  const bend = (id: string, b: Box | null) => {
    if (!b || h.bends?.(h.hanging()?.deck ?? null)) return;
    line.bump(id, (b.left + b.right) / 2, (b.right - b.left) * 0.7, 6);
  };
  const cardsOf = (deck: D | null): readonly string[] => (deck ? h.cards(deck) : []);
  const closed = (id: string): boolean => {
    const now = h.hanging();
    return !!now && h.closed(now.deck, id);
  };

  const can = (q: Q) => h.can(q);
  const foot = (q: Q) => h.foot(q, can(q));

  // ---------- the cards ----------

  function open(q: Q): void {
    if (openedAt || !resolve || cur !== q) return;
    openedAt = performance.now();
    hanging({ at: "down" });
    // what hangs there has the room under the line
    if (q.deck) line.to({ up: 1 });
    const ids = cardsOf(q.deck);
    ids.forEach((_, i) => run.later(h.calm() ? 0 : i * CARD_STEP_MS, () => sound.tick(0.35, 900 + i * 90)));
    foot(q);
    q.opened?.();
    // her eyes go to what she would take, and come back
    const mine = q.suggested && !hand && h.looks ? q.suggested : null;
    if (mine)
      run.later(220, () => {
        const b = h.box(mine);
        if (hand || cur !== q || !resolve || !b) return;
        h.looks?.([(b.left + b.right) / 2, b.top + 60]);
        run.later(850, () => h.attend());
      });
    idle();
  }

  async function shut(id: string | null): Promise<void> {
    clearTimeout(idleT);
    clearTimeout(hintT);
    line.flat();
    hand = null;
    felt = null;
    openedAt = 0;
    const deck = h.hanging()?.deck ?? null;
    h.foot(null);
    line.to({ up: 0 });
    if (!deck) return;
    const b = id !== null ? h.box(id) : null;
    if (id !== null && cardsOf(deck).includes(id)) {
      hanging({ took: id, near: null });
      sound.pluck(0.35 + Math.random() * 0.3, 0.5);
      const w = h.width();
      line.hit(b ? (b.left + b.right) / 2 : w / 2, 7, 60);
      await run.wait(330);
    }
    hanging({ at: "gone", near: null });
    await run.wait(300);
    h.hang(null);
  }

  /** Words that were made now, with the question somewhere in them. */
  function tellAndAsk(q: Q, text: string, how: SpeakHow): Promise<SayEnd> {
    const from = q.from ?? 0;
    if (!from) open(q);
    return mouth.tell(text, { ...how, ...(from ? { word: (i: number) => i >= from && open(q) } : {}) });
  }

  // ---------- what she says by herself ----------

  /** Nobody has to hurry; and she offers only what this question allows. */
  const patience = (q: Q): L => q.idle ?? h.patience(can(q));

  function idle(): void {
    clearTimeout(idleT);
    idleT = setTimeout(() => {
      const q = cur;
      if (!q || !resolve) return;
      const busy = run.held || h.busy();
      if (busy) return idle();
      if (mouth.busy || nudges > 1 || q.kind || h.writes()) return;
      nudges += 1;
      void run.quiet(asks.reply(patience(q), 1400));
    }, IDLE_AFTER_MS);
  }

  function hintLater(id: string): void {
    clearTimeout(hintT);
    const line = cur?.hint?.(id);
    if (line && !mouth.had(line)) hintT = setTimeout(() => asks.hint(id), HINT_AFTER_MS);
  }

  /** Something is said while a question is open, then the question stands there again; unless what was said is a
   *  question of its own ("stays"). */
  async function between(say: () => Promise<unknown>, rest: number): Promise<void> {
    const q = cur;
    const mine = resolve;
    if ((await say()) === "stays") return;
    await run.wait(rest);
    if (cur === q && resolve === mine && resolve) mouth.back();
  }

  const asks: Asks<Q, D, A, L> = {
    async ask(q) {
      await run.gate();
      cur = q;
      openedAt = 0;
      hand = null;
      felt = null;
      offered = null;
      stirred = false;
      if (q.hung && q.deck && h.hanging()) hanging({ deck: q.deck, step: q.step, stirred: false });
      else {
        hung += 1;
        under = null;
        h.hang(q.deck ? { n: hung, step: q.step, deck: q.deck, at: "up", took: null, near: null, stirred: false } : null);
      }
      h.about(q);
      foot(q);
      const wanted = run.keep(
        new Promise<A>((r) => {
          resolve = r;
        }),
      );
      wanted.catch(() => {});
      h.asking();
      const how = { question: true, ...(q.lead ? { lead: q.lead } : {}), ...(q.tag ? { tag: q.tag } : {}) };
      const quick = h.quick() && q.quick ? q.quick : q.line;
      const asking = q.text
        ? tellAndAsk(q, q.text, how)
        : quick
          ? mouth.speak(quick, { ...how, cue: (k) => k === 0 && open(q) })
          : Promise.resolve("done" as const);
      asking.then(
        () => {
          open(q);
          h.attend();
        },
        () => {},
      );
      const late = setTimeout(() => {
        if (cur === q && resolve && !openedAt && !mouth.busy) open(q);
      }, OPEN_AFTER_MS);
      let a: A;
      try {
        a = await wanted;
      } finally {
        clearTimeout(late);
      }
      const took = openedAt ? performance.now() - openedAt : 0;
      mouth.cut();
      await shut(h.took(a));
      if (cur === q) cur = null;
      h.about(null);
      return { answer: a, took };
    },

    hang(step, deck) {
      hung += 1;
      h.hang({ n: hung, step, deck, at: "down", took: null, near: null, stirred: false });
      line.to({ up: 1 });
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
      if (hand !== null) line.bump(hand, 0, 1, 0);
      hand = id;
      if (id !== null && offered !== null) {
        offered = null;
        asks.near(null);
        mouth.back();
      }
      clearTimeout(hintT);
      if (id !== null) bend(id, h.box(id));
      h.attend();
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
      asks.answer(h.picked(id));
    },
    pressNth(n) {
      const now = h.hanging();
      if (!now || !openedAt || !h.numbered(now.deck)) return false;
      const id = cardsOf(now.deck)[n - 1];
      if (!id) return false;
      asks.press(id);
      return true;
    },

    hint(id, now) {
      const q = cur;
      const line = q?.hint?.(id);
      if (!q || !resolve || !line || (hand !== id && !now)) return;
      if ((mouth.busy || h.talks()) && !now) {
        hintT = setTimeout(() => asks.hint(id), 400);
        return;
      }
      void run.quiet(asks.reply(line, 1500));
    },

    offer(id) {
      const q = cur;
      const open = id !== null && cardsOf(h.hanging()?.deck ?? null).includes(id) && !closed(id);
      offered = q && resolve && open ? id : null;
      asks.near(null);
      if (!q || !resolve || id === null) return;
      const means = q.hint?.(id);
      if (!open) {
        void run.quiet(asks.reply(means ?? h.huh, 1500));
        return;
      }
      // what it means, and whether it is the one: from here on a yes takes it
      void run.quiet(
        between(async () => {
          if (means && (await mouth.speak(means, { once: true, hold: 160 })) !== "done") return "over";
          if (offered !== id) return "over";
          await mouth.speak(h.that(id), { once: true });
          return offered === id ? "stays" : "over";
        }, 1500),
      );
    },

    near(to) {
      // the card she asks about stands out until something else does
      const id = to ?? offered;
      if (id === felt) return;
      if (felt !== null) line.bump(felt, 0, 1, 0);
      felt = id;
      if (id !== null && hand !== null) line.bump(hand, 0, 1, 0);
      hanging({ near: id });
      if (id !== null) {
        bend(id, h.box(id));
        sound.tick(0.35, 1100);
      }
      // what is chosen by seeing it is seen while it is being said
      if (cur && resolve && h.seen(cur)) cur.over?.(id);
    },

    async reply(id, rest = 900, how = {}) {
      await between(() => mouth.speak(id, { ...how, once: true }), rest);
    },
    async resume() {
      if (!mouth.left) return mouth.again();
      await between(() => mouth.resume(), 1200);
    },

    change(deck) {
      hanging({ deck });
    },
    refresh() {
      if (cur && resolve) foot(cur);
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
      line.flat();
      line.to({ up: 0 });
      h.hang(null);
      h.foot(null);
      h.about(null);
    },
  };
  return asks;
}
