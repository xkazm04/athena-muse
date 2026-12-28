// A talk, played. Whoever puts it up says which step comes next (steps.ts); here she says it, hangs up what can be
// chosen, and takes a touch, a key or the person's own words for an answer. It knows nothing of what the answers are
// for, sends nothing anywhere and asks no model: a wording that a list of words cannot decide is handed out (`read`).
//
// Three things hold whatever is asked. Nobody is taken to have chosen what they did not choose: a guess is offered, and
// a yes takes it. What was taken from their words is said back, with a way to say that it was not meant. And what the
// person says while she has nothing to ask is never lost: it is answered, or kept for the question that comes.

import { getLocale, t } from "../locale/t";
import type { Box, Line, Live, Sound } from "../meeting/types";
import { createAsks, type Askable, type Asks, type Can } from "./asks";
import { createMouth, type Mouth } from "./mouth";
import { roomOf } from "./room";
import { createRun, Halt, type Run } from "./run";
import { answers, idsOf, optionOf, SAME, suggestedOf, type By, type Given, type Step, type Turn, type Value } from "./steps";
import { named } from "./named";
import { readAnswer, type Command } from "./understand";
import { dayOf, plusDays } from "./understand/day";
import { createTalkView, NO_DRAFT, type Draft, type HangingOf, type TalkStore } from "./view";
import { sentencesOf, wordsOf } from "./words";

/** The next question may take this long before anything stands there in its place. */
const LATE_MS = 450;
/** She has been thinking for so long that she says so once more, and what can be done meanwhile. */
const LONG_MS = 20_000;
/** What was understood stays readable for this long after her sentence, before the next question. */
const REST_MS = 260;
const LAST_LETTER = 400;

/** What somebody's words meant to whoever put the talk up. Null: nothing either. */
export type Reading =
  /** An answer to the open question. `sure: false`: she asks whether it is that. */
  | { as: "answer"; value: Value; sure?: boolean }
  /** She answers them, and her question stands there again. */
  | { as: "say"; text: string }
  | null;

export interface Around {
  /** The question that is open; null while the next one is still being thought about. */
  step: Step | null;
  turns: readonly Turn[];
  /** They have answered or gone on meanwhile: nobody waits for this any more. */
  signal: AbortSignal;
}

export interface Next {
  signal: AbortSignal;
  /** What the person said while she was thinking, and she had no answer to. It grows as they speak. */
  said: readonly string[];
}

/** The part of a talk that whoever puts it up decides. */
export interface Course {
  /** The step after these; null: that was all. */
  next(turns: readonly Turn[], how: Next): Step | null | Promise<Step | null>;
  /** After every answer, and after one was taken back. */
  onTurns?(turns: readonly Turn[]): void;
  onOver?(turns: readonly Turn[]): void;
  /** Reads what a list of words could not. */
  read?(text: string, around: Around): Promise<Reading>;
  /** What stands there while the next question is thought about. */
  thinks?: string;
}

/** The voice and the ears of the place, where it has them: the first meeting's (meeting/live). */
export interface Voice {
  sound: Sound;
  live: Live;
}

export interface TalkOutside {
  line: Line;
  voice: Voice | null;
  /** Where a card hangs, or null. */
  box(card: string): Box | null;
  field: { focus(): void; blur(): void; text(): string; set(text: string): void };
  /** The keyboard goes on to the next card, or back to the one before it. */
  step(by: 1 | -1): void;
  now(): Date;
  calm(): boolean;
}

type Answered = { kind: "given"; given: Given } | { kind: "back" };

interface Question extends Askable<string, Step, Answered> {
  of: Step;
}

export interface Talk {
  readonly view: TalkStore;
  /** From these turns on; the first question when there are none. */
  start(turns: readonly Turn[]): void;
  /** A card was touched, or its number was pressed. */
  press(id: string): void;
  over(id: string | null, keys?: boolean): void;
  moved(): void;
  /** What is marked or moved to, before it is an answer. */
  draft(patch: Partial<Draft>): void;
  /** One place, day or step on, or back. */
  nudge(by: 1 | -1, far?: boolean): void;
  /** That is all; this is right. */
  take(): void;
  /** Enter: what is meant so far, or what she would take. */
  enter(): void;
  act(what: Command): void;
  said(text: string, spoken?: boolean): void;
  typed(): void;
  /** What she took from their words was not meant. */
  amiss(): void;
  hush(): void;
  /** She is speaking or writing right now. */
  readonly busy: boolean;
  /** Opens the microphone, or closes it. */
  listen(): void;
  number(n: number): boolean;
  resize(w: number, h: number): void;
  dispose(): void;
}

const silent = (): Voice => {
  const nothing = () => {};
  return {
    sound: { say: async () => "none", cut: nothing, has: () => false, tick: nothing, pluck: nothing, busy: false } as unknown as Sound,
    live: { speaks: false, telling: false, can: false, mic: false, turn: false, tell: async () => "none", hush: nothing, on: () => nothing, close: nothing, expect: nothing } as unknown as Live,
  };
};

export function createTalk(out: TalkOutside, course: Course): Talk {
  const view = createTalkView();
  const run: Run = createRun(out.calm);
  const { sound, live } = out.voice ?? silent();
  const { line } = out;
  const get = view.getState;
  const set = view.setState;

  let turns: readonly Turn[] = [];
  /** The next question is being thought about: this ends it. */
  let thinking: AbortController | null = null;
  let reading: AbortController | null = null;
  let offered: Value | null = null;
  let kept: string[] = [];
  let goBack: (() => void) | null = null;
  let heardT: ReturnType<typeof setTimeout> | undefined;

  const today = () => dayOf(out.now());

  // ---------- what the first meeting has, too ----------

  const mouth: Mouth<string> = createMouth<string>({
    run,
    sound,
    live,
    string: line,
    page: get,
    write: set,
    unsay: () => set({ heard: null }),
    veil: () => {},
    width: () => get().room.w,
    spoken: () => getLocale() === "en",
    line: (id) => id,
    heard: (id) => id,
    // here a line is its own words, and nobody has recorded them
    recorded: () => null,
    shorter: (id) => id,
    words: () => "",
  });

  const canOf = (step: Step): Can & { unknown: boolean } => ({
    back: (step.can?.back ?? true) && turns.length > 0,
    decide: step.can?.decide ?? true,
    unknown: step.can?.unknown ?? true,
    later: step.can?.later ?? true,
  });

  const asks: Asks<Question, Step, Answered, string> = createAsks<string, Step, Answered, Question>({
    run,
    mouth,
    line,
    sound,
    calm: out.calm,
    width: () => get().room.w,
    box: out.box,
    hanging: () => get().hanging,
    hang: (hanging: HangingOf<Step> | null) => set({ hanging }),
    cards: ({ answer }) => (answer.as === "scale" ? Array.from({ length: answer.stops }, (_, i) => String(i)) : idsOf(answer)),
    closed: ({ answer }, id) => optionOf(answer, id)?.closed !== undefined,
    numbered: ({ answer }) => answer.as !== "day" && answer.as !== "amount" && answer.as !== "words",
    can: (q) => canOf(q.of),
    foot: (q) => set({ foot: q ? { ...canOf(q.of), why: !!q.of.why } : null }),
    about: () => {},
    picked: (id) => ({ kind: "given", given: { value: valueOf(asks.now!.of, id), by: "hand" } }),
    took: (a) => (a.kind === "given" ? cardOf(a.given.value) : null),
    asking: () => {},
    busy: () => live.turn || reading !== null || get().draft !== NO_DRAFT,
    talks: () => live.turn,
    writes: () => !!out.field.text(),
    quick: () => false,
    attend: () => {},
    seen: () => false,
    patience: ({ decide }) => (decide ? t("talk.idle.decide") : t("talk.idle")),
    get huh() {
      return t("talk.huh");
    },
    that: () => t("talk.that"),
  });

  // ---------- answers ----------

  function cardOf(value: Value): string | null {
    if (value.as === "one") return value.id;
    if (value.as === "compare") return value.id ?? SAME;
    if (value.as === "yes") return value.yes ? "yes" : "no";
    return value.as === "scale" ? String(value.at) : null;
  }
  function valueOf({ answer }: Step, id: string): Value {
    if (answer.as === "compare") return { as: "compare", id: id === SAME ? null : id };
    if (answer.as === "yes") return { as: "yes", yes: id === "yes" };
    return answer.as === "scale" ? { as: "scale", at: Number(id) } : { as: "one", id };
  }
  /** A value as something that is not an answer yet. */
  function draftOf(value: Value | null): Draft {
    switch (value?.as) {
      case "several":
        return { ...NO_DRAFT, ids: value.ids };
      case "scale":
        return { ...NO_DRAFT, at: value.at };
      case "day":
        return { ...NO_DRAFT, day: value.day };
      case "amount":
        return { ...NO_DRAFT, amount: value.amount };
      default:
        return NO_DRAFT;
    }
  }

  const open = (): Step | null => (asks.waiting ? (asks.now?.of ?? null) : null);
  const same = (step: Step) => open() === step;
  const reply = (text: string, rest = 1100) => void run.quiet(asks.reply(text, rest));

  /** After yes or no she may want to know why. */
  const wantsReason = ({ answer }: Step, value: Value) =>
    answer.as === "yes" && value.as === "yes" && value.reason === undefined && get().draft.yes === null && (answer.reason === "either" || answer.reason === (value.yes ? "yes" : "no"));

  function give(value: Value, by: By, text?: string): void {
    const step = open();
    if (!step) return;
    if (wantsReason(step, value)) {
      offered = null;
      set({ draft: { ...NO_DRAFT, yes: (value as Extract<Value, { as: "yes" }>).yes } });
      asks.near(cardOf(value));
      return reply(t("talk.reason"), 60_000);
    }
    if (!answers(step, value)) return reply(t("talk.huh"));
    asks.answer({ kind: "given", given: { value, by, ...(text !== undefined ? { text } : {}) } });
  }

  /** It may be that: she shows it, asks, and a yes takes it. */
  function offer(value: Value, text: string): void {
    const step = open();
    if (!step) return;
    const card = cardOf(value);
    const closed = card !== null ? optionOf(step.answer, card)?.closed : undefined;
    if (closed !== undefined) return reply(closed);
    if (!answers(step, value)) return reply(t("talk.huh"));
    offered = value;
    offeredText = text;
    set({ draft: draftOf(value) });
    asks.near(card);
    void run.quiet(mouth.speak(t("talk.mean", { what: named(step, value) }), { once: true }));
  }
  let offeredText = "";
  function letGo(): void {
    if (!offered) return;
    offered = null;
    asks.near(null);
  }

  /** What is marked, moved to or offered, as an answer; null when there is nothing yet. */
  function drafted(step: Step): Value | null {
    const { ids, at, day, amount, yes, reason } = get().draft;
    switch (step.answer.as) {
      case "several":
        return { as: "several", ids };
      case "scale":
        return at !== null ? { as: "scale", at } : suggestedOf(step);
      case "day":
        return day !== null ? { as: "day", day } : suggestedOf(step);
      case "amount":
        return amount !== null ? { as: "amount", amount } : suggestedOf(step);
      case "yes":
        return yes !== null ? { as: "yes", yes, ...(reason.trim() ? { reason: reason.trim() } : { reason: undefined }) } : null;
      default:
        return null;
    }
  }

  function take(by: By = "hand", text?: string): void {
    const step = open();
    if (!step) return;
    if (offered) {
      const value = offered;
      offered = null;
      return give(value, "words", offeredText);
    }
    const value = drafted(step);
    const { answer } = step;
    if (value?.as === "yes") {
      const { yes, reason } = value;
      return void asks.answer({ kind: "given", given: { value: { as: "yes", yes, ...(reason ? { reason } : {}) }, by, ...(text !== undefined ? { text } : {}) } });
    }
    if (value && answers(step, value)) return give(value, by, text);
    // her own suggestion counts for Enter, as in the first meeting; several of them are never taken unseen
    const mine = answer.as === "several" ? null : suggestedOf(step);
    if (mine && by === "hand") return give(mine, by);
    reply(answer.as === "several" ? t("talk.none") : t("talk.which"));
  }

  /** What she takes when she may choose. */
  function decide(step: Step): void {
    const mine = suggestedOf(step);
    asks.answer({ kind: "given", given: { value: mine ?? { as: "open", how: "decide" }, by: mine ? "her" : "words" } });
  }

  function act(what: Command): void {
    const step = open();
    if (what === "hush") return mouth.cut();
    if (what === "back") return step ? (canOf(step).back ? asks.answer({ kind: "back" }) : reply(t("talk.first"))) : goBack?.();
    if (!step) return;
    const can = canOf(step);
    switch (what) {
      case "decide":
        return can.decide ? decide(step) : reply(t("talk.yours"));
      case "unknown":
        return can.unknown ? asks.answer({ kind: "given", given: { value: { as: "open", how: "unknown" }, by: "words" } }) : reply(t("talk.needed"));
      case "later":
        return can.later ? asks.answer({ kind: "given", given: { value: { as: "open", how: "later" }, by: "words" } }) : reply(t("talk.needed"));
      case "why":
        return reply(step.why ?? t("talk.why.none"), 1600);
      case "repeat":
        return void run.quiet(mouth.again());
      case "wait":
        asks.patient();
        return reply(t("talk.wait"));
    }
  }

  // ---------- what they say ----------

  function show(text: string): void {
    clearTimeout(heardT);
    set({ heard: { text, done: true } });
    heardT = setTimeout(() => set({ heard: null }), 2600 + LAST_LETTER);
  }

  async function loose(text: string): Promise<void> {
    const step = open();
    reading?.abort();
    const mine = (reading = new AbortController());
    let read: Reading = null;
    if (course.read) {
      set({ reads: true });
      line.to({ think: 1 });
      try {
        read = await run.keep(course.read(text, { step, turns, signal: mine.signal }));
      } catch (e) {
        if (e instanceof Halt) throw e;
        // it could not be read: that is the same as not understood, and the question is still there
      } finally {
        if (reading === mine) {
          reading = null;
          set({ reads: false });
          if (!thinking) line.to({ think: 0 });
        }
      }
    } else reading = null;
    // they went on in the meantime: what this was about is settled
    if (mine.signal.aborted || (step ? !same(step) : asks.waiting)) return;
    if (read?.as === "say") {
      if (step) return asks.reply(read.text, 1600);
      await mouth.speak(read.text, { once: true, aside: true, hold: 900 });
      return;
    }
    if (!step) {
      kept.push(text);
      await mouth.speak(t("talk.kept"), { once: true, aside: true, hold: 500 });
      return;
    }
    if (read?.as === "answer") return read.sure === false ? offer(read.value, text) : give(read.value, "words", text);
    if (step.own) return give({ as: "words", text }, "words", text);
    return asks.reply(t("talk.huh"));
  }

  function mark(step: Step, ids: readonly string[], out_: readonly string[], all: boolean, text: string): void {
    const kind = step.answer;
    if (kind.as !== "several") return;
    const now = get().draft.ids;
    const next = kind.options.filter((o) => o.always || (o.closed === undefined && !out_.includes(o.id) && (ids.includes(o.id) || now.includes(o.id)))).map((o) => o.id);
    const refused = ids.map((id) => optionOf(kind, id)?.closed).find((c) => c !== undefined);
    set({ draft: { ...get().draft, ids: next } });
    if (refused !== undefined) return reply(refused);
    if (all) return next.length >= (kind.least ?? 1) ? give({ as: "several", ids: next }, "words", text) : reply(t("talk.none"));
    reply(next.length ? t("talk.marked", { what: named(step, { as: "several", ids: next }) }) : t("talk.none"), 60_000);
  }

  function hear(step: Step, text: string, early = false): void {
    const r = readAnswer({ text, step, draft: get().draft, offered, today: today() });
    if (r.as !== "take") letGo();
    switch (r.as) {
      case "value":
        return r.sure && !early ? give(r.value, "words", text) : offer(r.value, text);
      case "mark":
        return mark(step, r.ids, r.out, r.all && !early, text);
      case "take":
        return early ? undefined : take("words", text);
      case "no":
        set({ draft: NO_DRAFT });
        return reply(t("talk.which"));
      case "move":
        return nudge(r.by as 1 | -1);
      case "do":
        return early ? undefined : act(r.what);
      case "nothing":
        return mouth.back();
      case "loose":
        return void run.quiet(loose(text));
    }
  }

  function said(text: string): void {
    const words = text.trim();
    out.field.set("");
    out.field.blur();
    if (!words) return;
    show(words);
    const step = open();
    if (step) return hear(step, words);
    if (!thinking) return void kept.push(words);
    // she thinks: they may still go back, be quiet, or say something else
    const r = readAnswer({ text: words, step: WAITING, draft: NO_DRAFT, offered: null, today: today() });
    if (r.as === "do") return act(r.what);
    if (r.as !== "nothing") void run.quiet(loose(words));
  }

  // ---------- by hand ----------

  function press(id: string): void {
    const step = open();
    if (!step) return;
    const kind = step.answer;
    const option = optionOf(kind, id);
    letGo();
    if (option?.closed !== undefined) return reply(option.closed);
    if (kind.as === "several") {
      const { ids } = get().draft;
      if (option?.always) return;
      sound.tick(0.4, ids.includes(id) ? 760 : 1050);
      return draft({ ids: kind.options.filter((o) => (o.id === id ? !ids.includes(id) : ids.includes(o.id))).map((o) => o.id) });
    }
    // on a scale a touch only moves the mark: how it reads there is seen before it counts
    if (kind.as === "scale") return draft({ at: Number(id) });
    if (kind.as === "yes" && get().draft.yes !== null) set({ draft: NO_DRAFT });
    give(valueOf(step, id), "hand");
  }

  function draft(patch: Partial<Draft>): void {
    if (!open()) return;
    letGo();
    set({ draft: { ...get().draft, ...patch } });
  }

  function nudge(by: 1 | -1, far = false): void {
    const step = open();
    if (!step) return;
    const kind = step.answer;
    const now = get().draft;
    if (kind.as === "scale") {
      const from = now.at ?? kind.suggest ?? Math.floor((kind.stops - 1) / 2);
      return draft({ at: Math.min(kind.stops - 1, Math.max(0, from + by)) });
    }
    if (kind.as === "amount") {
      const step_ = (kind.by ?? 1) * (far ? 10 : 1);
      const from = now.amount ?? kind.suggest ?? kind.from ?? 0;
      const next = Math.round((from + by * step_) * 100) / 100;
      return draft({ amount: Math.min(kind.to ?? Infinity, Math.max(kind.from ?? -Infinity, next)) });
    }
    if (kind.as === "day") {
      const from = now.day ?? kind.suggest ?? kind.from ?? today();
      const next = far ? plusDays(from, 7 * by) : plusDays(from, by);
      return draft({ day: inTime(kind, next) });
    }
  }

  const inTime = ({ from, to }: { from?: string; to?: string }, day: string) => (from && day < from ? from : to && day > to ? to : day);

  // ---------- one step after the other ----------

  function questionOf(step: Step): Question {
    const { words } = wordsOf(step.ask);
    const sentences = sentencesOf(words);
    const mine = suggestedOf(step);
    return {
      of: step,
      step: step.id,
      text: step.ask,
      // what can be chosen comes with the sentence that asks for it
      from: sentences.indexOf(sentences.at(-1) ?? 0),
      deck: step,
      ...(mine && cardOf(mine) !== null ? { suggested: cardOf(mine)! } : {}),
      press,
      hint: (id) => optionOf(step.answer, id)?.closed ?? optionOf(step.answer, id)?.hint ?? null,
    };
  }

  const usual = ({ answer }: Step): Draft => (answer.as === "several" && answer.options.some((o) => o.always) ? { ...NO_DRAFT, ids: answer.options.filter((o) => o.always).map((o) => o.id) } : NO_DRAFT);

  async function put(step: Step, was: Value | null): Promise<Answered> {
    offered = null;
    set({ at: "asks", was, draft: was && was.as === step.answer.as && was.as !== "yes" ? draftOf(was) : usual(step) });
    lay(step);
    if (step.says) await mouth.speak(step.says, { once: true, hold: 260 });
    const asking = asks.ask(questionOf(step));
    // what they said before she asked may be the answer: it is offered, never taken
    const early = kept;
    kept = [];
    if (early.length)
      run.later(LATE_MS, () => {
        if (same(step)) hear(step, early.at(-1)!, true);
      });
    const { answer } = await asking;
    reading?.abort();
    offered = null;
    clearTimeout(heardT);
    set({ heard: null, was: null });
    return answer;
  }

  /** Waits for the next step. `back`: they did not want to wait. */
  async function think(): Promise<Step | null | "back"> {
    const mine = (thinking = new AbortController());
    kept = [];
    const back = new Promise<"back">((r) => {
      goBack = () => {
        if (turns.length) r("back");
      };
    });
    const late = setTimeout(() => {
      set({ at: "thinks", foot: { back: turns.length > 0, why: false, decide: false, unknown: false, later: false } });
      lay(null);
      line.to({ think: 1 });
      void run.quiet(mouth.speak(course.thinks ?? t("talk.thinks"), { once: true }));
    }, LATE_MS);
    const long = setTimeout(() => void run.quiet(mouth.speak(t("talk.thinks.long"), { once: true })), LONG_MS);
    try {
      return await run.keep(Promise.race([Promise.resolve(course.next(turns, { signal: mine.signal, said: kept })), back]));
    } finally {
      clearTimeout(late);
      clearTimeout(long);
      // its answer is not waited for any more, or it is here
      mine.abort();
      if (thinking === mine) thinking = null;
      goBack = null;
      if (!run.held) line.to({ think: 0 });
    }
  }

  async function stuck(): Promise<void> {
    const again: Step = { id: "talk.stuck", ask: t("talk.stuck"), answer: { as: "one", options: [{ id: "again", title: t("talk.again") }], suggest: "again" }, can: { decide: false, unknown: false, later: false } };
    set({ at: "stuck", understood: null });
    lay(again);
    const { answer } = await asks.ask(questionOf(again));
    if (answer.kind === "back") undo();
  }

  let redo: Turn | null = null;
  function undo(): void {
    redo = turns.at(-1) ?? null;
    turns = turns.slice(0, -1);
    set({ understood: null });
    course.onTurns?.(turns);
  }

  async function go(): Promise<void> {
    for (;;) {
      let step: Step | null;
      let was: Value | null = null;
      if (redo) {
        step = redo.step;
        was = redo.given.value;
        redo = null;
      } else {
        try {
          const next = await think();
          if (next === "back") {
            mouth.cut();
            undo();
            continue;
          }
          step = next;
        } catch (e) {
          if (e instanceof Halt) throw e;
          await stuck();
          continue;
        }
      }
      if (!step) break;
      const answer = await put(step, was);
      if (answer.kind === "back") {
        undo();
        continue;
      }
      const { given } = answer;
      turns = [...turns, { step, given }];
      // what came from their words, or from her, is said back; what a hand chose was seen
      set({ draft: NO_DRAFT, understood: given.by === "hand" ? null : { text: named(step, given.value), by: given.by } });
      course.onTurns?.(turns);
      const says = given.value.as === "one" || given.value.as === "compare" ? given.value.id && optionOf(step.answer, given.value.id)?.says : undefined;
      if (says) await mouth.speak(says, { once: true, hold: REST_MS });
    }
    set({ at: "over", foot: null, caption: null, understood: null });
    lay(null);
    course.onOver?.(turns);
  }

  function lay(step: Step | null): void {
    const { w, h } = get().room;
    const room = roomOf(w, h, step);
    set({ room });
    line.goto(room.line);
  }

  const offs = [
    live.on("words", (text, done) => set({ heard: { text, done } })),
    live.on("turn", (text) => said(text)),
    live.on("start", () => mouth.cut()),
    live.on("lost", () => set({ heard: null })),
    live.on("mic", (on) => set({ ears: on ? "open" : "off" })),
  ];
  set({ ears: live.can ? (live.mic ? "open" : "off") : "never" });

  return {
    view,
    start(from) {
      line.jump({ her: 1, you: 1 });
      run.halt();
      asks.drop();
      turns = from;
      void run.quiet(go());
    },
    press: asks.press,
    over: asks.over,
    moved: asks.moved,
    draft,
    nudge,
    take: () => take(),
    enter() {
      if (asks.open) take();
    },
    act,
    said,
    typed() {
      if (mouth.busy) mouth.cut();
      line.hit(get().room.w * (0.4 + 0.2 * Math.random()), 3, 30);
    },
    amiss() {
      if (open()) act("back");
      else goBack?.();
    },
    hush: () => mouth.cut(),
    get busy() {
      return mouth.busy;
    },
    listen() {
      if (live.mic) return live.close();
      void live.open().then(
        () => set({ ears: "open" }),
        () => reply(t("talk.deaf")),
      );
    },
    number: asks.pressNth,
    resize(w, h) {
      const before = get().room;
      if (w === before.w && h === before.h) return;
      set({ room: { ...before, w, h } });
      lay(get().at === "thinks" ? null : (asks.now?.of ?? null));
    },
    dispose() {
      run.halt();
      thinking?.abort();
      reading?.abort();
      asks.drop();
      clearTimeout(heardT);
      for (const off of offs) off();
    },
  };
}

/** While she thinks nothing is asked, and only what can be said at any time means something. */
const WAITING: Step = { id: "talk.waits", ask: "", answer: { as: "one", options: [] } };
