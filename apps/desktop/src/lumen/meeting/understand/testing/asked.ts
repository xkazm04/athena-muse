// For the tests of what a sentence means: the questions of the meeting as its steps ask them (steps/*.ts), with the
// words that really stand on the cards, and a short way to write a meaning down, so that a table of sentences can be
// read by a person:
//
//   flock: the birds, please | I'll take the first one      taken
//   show flock: birds? | show me the birds                  shown, or spoken of, and nothing is decided
//   flock 0.7: the statue is nice, but I'll take the birds  said in passing: a step that can show it shows it first
//   said: my cat is purple                                  no answer to the question

import { wholeUsdOf } from "../../../locale/format";
import { getLocale, setLocale, t, type Locale, type MessageKey } from "../../../locale/t";
import { stepChoices } from "../../talk/choices";
import { VOICES } from "../../voices";
import { nameOf, read, type Asked, type Choice, type Meaning, type StepId } from "..";

const card = (id: string, ...words: readonly MessageKey[]): Choice => ({ id, words: words.map((w) => t(w)) });
const amount = (n: number): Choice => ({ id: String(n), words: [wholeUsdOf(n)] });

const NONE: Asked["can"] = { back: false, later: false, skip: false, decide: false };
/** What most questions allow. */
const MOST: Asked["can"] = { back: true, later: true, skip: false, decide: true };
const BACK: Asked["can"] = { ...NONE, back: true };

const ORDER: readonly StepId[] = ["ears", "name", "wish", "engine", "sign", "pace", "voice", "light", "form", "manner", "candour", "hear", "twin", "summary"];
/** One question, with everything before it settled. */
const ask = (step: StepId, choices: readonly Choice[], more: Partial<Asked> = {}): Asked => ({
  step,
  choices,
  can: MOST,
  settled: ORDER.slice(0, ORDER.indexOf(step)),
  all: stepChoices(),
  now: { manner: "11" },
  ...more,
});

/** Every question, in the language that is spoken now. */
function questions() {
  const all = stepChoices();
  const engines = all.engine!;
  const there: Choice = { id: "there", words: t("meet.ready.words").split("|") };
  /** She waits for this one, and the others can still be named. */
  const waiting = (one: string, first: readonly Choice[]): Asked => ask("engine", [...first, ...engines.filter((e) => e.id !== one)], { can: BACK });
  const voices = VOICES.map((v): Choice => ({ id: v.id, words: [t(v.name), t(v.accent)] }));
  const mail = [card("paste", "meet.twin.paste"), card("gmail", "meet.twin.gmail"), card("outlook", "meet.twin.outlook"), card("slack", "meet.twin.slack"), card("no", "meet.twin.no")];
  // what she found out is worded by her mind, and in the language they write
  const habits: readonly Choice[] = [card("right", "meet.twin.right"), { id: "h1", words: ["Short sentences"] }, { id: "h2", words: ["No greeting"] }, { id: "h3", words: ["Says cheers at the end"] }];
  const noDecide = { ...MOST, decide: false };
  return {
    /** She introduces herself, and nothing is asked yet. */
    hello: ask("ears", [], { can: { ...NONE, skip: true } }),
    /** She says something between two questions. */
    between: ask("voice", [], { can: NONE }),
    ears: ask("ears", [card("yes", "meet.ears.yes"), card("no", "meet.ears.no")], { can: { ...NONE, skip: true } }),
    name: ask("name", [], { can: { ...NONE, later: true, skip: true } }),
    nameRight: ask("name", [card("yes", "meet.name.yes"), card("no", "meet.name.no")], { can: { ...NONE, skip: true } }),
    wish: ask("wish", [card("wedding", "meet.wish.wedding"), card("flat", "meet.wish.flat"), card("japan", "meet.wish.japan")], { can: { ...NONE, later: true, skip: true } }),
    wishRight: ask("wish", [card("yes", "meet.wish.sure"), card("no", "meet.wish.again")], { can: { ...NONE, skip: true } }),
    engine: ask("engine", engines, { suggested: "claude" }),
    /** Claude, ChatGPT or a model here still needs a program or a sign-in. */
    claudeWaits: waiting("claude", [there]),
    chatgptWaits: waiting("chatgpt", [there]),
    localWaits: waiting("local", [there]),
    whoseKey: ask("engine", [card("anthropic", "meet.engine.key.anthropic"), card("openai", "meet.engine.key.openai")], { can: BACK }),
    keyWaits: waiting("key", []),
    cap: ask("engine", [5, 10, 20, 50].map(amount), { suggested: "20", can: { ...MOST, later: false } }),
    /** The paper with her first message lies there, to be signed by hand. */
    paper: ask("sign", [], { can: BACK }),
    failed: ask("sign", [card("again", "meet.fail.again"), card("other", "meet.fail.other"), card("later", "meet.fail.later")], { suggested: "again", can: { ...NONE, decide: true } }),
    /** Her first thought ends with a question of her own. */
    thought: ask("sign", [], { can: { ...NONE, later: true } }),
    pace: ask("pace", [card("ask", "meet.pace.ask"), card("auto", "meet.pace.auto")], { can: BACK }),
    voice: ask("voice", voices, { suggested: "af_heart" }),
    /** Emma has just spoken. */
    voiceOfEmma: ask("voice", voices, { suggested: "af_heart", tried: "bf_emma" }),
    light: ask("light", all.light!, { suggested: "night" }),
    /** The birds stand there. */
    form: ask("form", all.form!, { suggested: "flock", tried: "flock" }),
    formOfStone: ask("form", all.form!, { suggested: "flock", tried: "stone" }),
    manner: ask("manner", all.manner!, { suggested: "11", tried: "11" }),
    candour: ask("candour", all.candour!, { suggested: "once" }),
    hear: ask("hear", all.hear!, { suggested: "here" }),
    twin: ask("twin", mail, { suggested: "gmail", can: { ...MOST, later: false } }),
    /** No mailbox is connected. It has no card, and may still be named. */
    twinAlone: ask("twin", [card("paste", "meet.twin.paste"), card("no", "meet.twin.no"), card("account", "meet.twin.account")], { suggested: "paste", can: { ...MOST, later: false } }),
    pasting: ask("twin", [], { can: noDecide }),
    habits: ask("twin", habits, { can: noDecide }),
    draft: ask("twin", [card("yes", "meet.twin.right"), card("short", "meet.twin.shorter"), card("warm", "meet.twin.warmer")], { can: noDecide }),
    /** Nothing was sent yet: shall it go now? The paper comes after it. */
    wake: ask("summary", [card("yes", "meet.sum.wake"), card("no", "meet.sum.sleep")], { suggested: "yes", can: NONE }),
    open: ask("summary", [card("now", "meet.sum.now"), card("later", "meet.sum.later")], { suggested: "later", can: { ...MOST, back: false } }),
  } satisfies Record<string, Asked>;
}

function questionsIn(locale: Locale): ReturnType<typeof questions> {
  const before = getLocale();
  setLocale(locale);
  const all = questions();
  setLocale(before);
  return all;
}

export const QUESTIONS = questionsIn("en");
/** The same questions on an Arabic page. */
export const IN_ARABIC = questionsIn("ar");
export type QuestionId = keyof typeof QUESTIONS;

/** Sentences by the question they answer: a line is a meaning and the sentences that have it. */
export type Table = Partial<Record<QuestionId, string>>;

/** A meaning in a few words, as the tables write it. */
export function say(m: Meaning): string {
  switch (m.kind) {
    case "pick":
      return `${m.first ? "show " : ""}${m.id}${m.sure < 0.9 ? ` ${m.sure}` : ""}`;
    case "many":
      return `many ${Object.entries(m.set)
        .map(([step, id]) => `${step}=${id}`)
        .join(" ")}`;
    case "ask":
      return m.about ? `ask ${m.about}` : "ask";
    case "go":
      return `go ${m.step}`;
    case "name":
      return `${m.spelled ? "spelled" : "name"} ${m.name}`;
    case "wish":
      return `wish${m.asks ? "?" : ""} ${m.picture === "own" ? "" : `[${m.picture}] `}${m.short}`;
    case "fix":
      return `fix ${m.what} ${m.what === "name" ? nameOf(m.text)?.name : m.text}`;
    case "said":
      return m.as ? `said ${m.as}` : "said";
    default:
      return m.kind;
  }
}

export interface Line {
  text: string;
  means: string;
}

/** The sentences of a table, one by one. */
export const linesOf = (table: string): Line[] =>
  table
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .flatMap((l) => {
      const at = l.indexOf(": ");
      const means = l.slice(0, at);
      return l
        .slice(at + 2)
        .split(" | ")
        .map((text) => ({ text, means }));
    });

/** What is understood otherwise than it is written there. */
export const wrong = (asked: Asked, table: string): string[] =>
  linesOf(table).flatMap(({ text, means }) => {
    const got = say(read(text, asked));
    return got === means ? [] : [`"${text}" is "${got}" and should be "${means}"`];
  });
