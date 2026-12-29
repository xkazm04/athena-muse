// What somebody's own words mean for the question that is open, found with lists of words and without a model. The small
// vocabulary (yes, later, you choose, go back) and the naming of cards are the first meeting's (meeting/understand).
//
// The rule is the same as there: nobody is taken to have chosen what they did not choose. What is only likely comes
// back as not `sure`, and she asks whether it is that. What a list of words cannot decide is `loose`: whoever put the
// talk up may read it.

import type { StepId } from "../../meeting/kept";
import { BACK, DECIDE, HELLO, KEEP, LATER, NO, NOD, ONWARD, phrases, says, SKIP, THANKS, YES } from "../../meeting/understand/phrases";
import { partsOf, sentence, type Sentence } from "../../meeting/understand/sentence";
import { isContent } from "../../meeting/understand/small";
import { read } from "../../meeting/understand";
import type { Asked, Choice, Meaning } from "../../meeting/understand";
import { choicesNamed } from "../../meeting/understand/named";
import { optionOf, SAME, type Kind, type Step, type Value } from "../steps";
import type { Draft } from "../view";
import { numbersIn } from "./amount";
import { dayIn } from "./day";

export type Command = "back" | "later" | "decide" | "unknown" | "why" | "repeat" | "wait" | "hush";

export type Reading =
  /** `sure`: they said so. Otherwise she asks whether it is that. */
  | { as: "value"; value: Value; sure: boolean }
  /** Several: these are marked, or taken out. `all`: and that is all of them. */
  | { as: "mark"; ids: readonly string[]; out: readonly string[]; all: boolean }
  /** What is marked, moved to or offered is the answer. */
  | { as: "take" }
  /** What was offered is not it. */
  | { as: "no" }
  /** A little more, or a little less. */
  | { as: "move"; by: number }
  | { as: "do"; what: Command }
  /** They are being kind: it needs no answer. */
  | { as: "nothing" }
  | { as: "loose" };

/** A step the meeting's reader knows nothing of: only the words on the cards count, and what can be said anywhere. */
const ANYWHERE = "talk" as StepId;

const THAT_IS_ALL = phrases(`
  that's all, that is all, that's all of them, that's everything, that's the lot, all done, done, i'm done, finished, i'm finished, ready, i'm ready, nothing else, nothing more, no more, no others, only those, only these, just those, just these, those are all, that's it,
  هذا كل شيء, هذا كل شي, انتهيت, لا شيء اخر, فقط, هذا يكفي, تم
`);
const NONE = phrases("none, none of them, none of these, none of those, not one of them, nothing, neither, no one of them, لا شيء, ولا واحد, لا احد منها");
const EVERY = phrases("all, all of them, all of these, all of those, everything, every one of them, each of them, both, both of them, الكل, كلها, جميعها, كلاهما");
const WHY = phrases("why, why do you ask, why are you asking, why do you want to know, why is that, what for, what is that for, what's that for, لماذا, لماذا تسالين, لم تسالين, ليش");
const ALIKE = phrases("the same, no difference, there's no difference, neither, neither of them, both, both are fine, they're the same, equal, equally, it's the same, نفس الشيء, لا فرق, كلاهما, متساويان");
/** In the list of what is put off, these say that they do not know. */
const NOT_KNOWN = /know|sure|idea|clue|say|tell|decide|اعرف|ادري|متاكد|فكره|فكرة/;

const EXCEPT = / (?:except|but not|without|apart from|other than|not|ما عدا|الا|بدون|دون|ليس) /;
const WHOLE = / (?:only|just|that's all|nothing else|فقط) /;
const REFUSES = / (?:not|no|never|don't|doesn't|won't|isn't|لا|ليس|لست) /;
const BECAUSE = /^(.*?)[\s,.:;–-]*\b(?:because|since|as it|as they|cause)\b[\s,:]*(.+)$/is;
const BECAUSE_AR = /^(.*?)[\s،.:؛-]*((?:لأن|لان|بسبب).+)$/s;

const DISTINCT = new WeakMap<readonly unknown[], readonly Choice[]>();
/** A card is named by its title, by the words that came with it, and by a word of its title that no other card has. */
function choicesOf(kind: Kind): readonly Choice[] {
  if (kind.as !== "one" && kind.as !== "several" && kind.as !== "compare") return [];
  const before = DISTINCT.get(kind.options);
  if (before) return before;
  const content = kind.options.map((o) => new Set(sentence(o.title).words.filter((w) => isContent(w) && w.length > 2)));
  const all = kind.options.map((o, i) => ({
    id: o.id,
    words: [o.title, ...(o.words ?? []), ...[...content[i]!].filter((w) => content.every((c, k) => k === i || !c.has(w)))],
  }));
  DISTINCT.set(kind.options, all);
  return all;
}

const askedOf = (choices: readonly Choice[], suggested?: string, tried?: string): Asked => ({
  step: ANYWHERE,
  choices,
  ...(suggested !== undefined ? { suggested } : {}),
  ...(tried !== undefined ? { tried } : {}),
  can: { back: true, later: true, skip: false, decide: true },
  settled: [],
});

const value = (of: Value, sure = true): Reading => ({ as: "value", value: of, sure });

// ---------- what can be said to any question ----------

function command(s: Sentence): Command | null {
  if (says(s, DECIDE)) return "decide";
  if (says(s, LATER)) return s.cores.some((c) => NOT_KNOWN.test(c)) ? "unknown" : "later";
  if (says(s, SKIP)) return "later";
  if (says(s, BACK)) return "back";
  if (says(s, WHY)) return "why";
  return null;
}

/** The orders the meeting's reader knows: a moment, quiet, once more. */
function order(m: Meaning): Reading | null {
  switch (m.kind) {
    case "wait":
    case "repeat":
    case "hush":
      return { as: "do", what: m.kind };
    case "decide":
    case "back":
      return { as: "do", what: m.kind };
    default:
      return null;
  }
}

// ---------- by the kind of question ----------

function one(s: Sentence, kind: Extract<Kind, { as: "one" | "compare" }>, offered: string | undefined): Reading | null {
  if (kind.as === "compare" && kind.same !== undefined && (says(s, ALIKE) || sentence(kind.same).cores.some((c) => s.cores.includes(c)))) return value({ as: "compare", id: null });
  const m = read(s.raw, askedOf(choicesOf(kind), kind.suggest === SAME ? undefined : kind.suggest, offered));
  if (m.kind !== "pick") return m.kind === "keep" && offered !== undefined ? { as: "take" } : order(m);
  const of: Value = kind.as === "one" ? { as: "one", id: m.id } : { as: "compare", id: m.id };
  return value(of, !m.first && m.sure >= 0.7);
}

function several(s: Sentence, kind: Extract<Kind, { as: "several" }>): Reading | null {
  const every = kind.options.filter((o) => o.closed === undefined).map((o) => o.id);
  if (says(s, NONE)) return { as: "mark", ids: [], out: every, all: true };
  if (says(s, EVERY)) return { as: "mark", ids: every, out: [], all: true };
  if (s.asks) return null;
  const named = (words: string) => {
    const part = sentence(words);
    return [...new Set(choicesNamed(part, askedOf(choicesOf(kind))).flatMap((n) => (n.ids.length === 1 ? n.ids : [])))];
  };
  // "everything except the glaze", "the kiln, but not my hours"
  const cut = EXCEPT.exec(s.t);
  const before = cut ? s.t.slice(0, cut.index + 1) : s.t;
  const out = cut ? named(s.t.slice(cut.index + cut[0].length - 1)) : [];
  const all = cut && / (?:all|everything|every|الكل|كلها|كل) /.test(before);
  const ids = (all ? every : named(before)).filter((id) => !out.includes(id));
  if (!ids.length && !out.length) return null;
  return { as: "mark", ids, out, all: !!all || (WHOLE.test(s.t) && !out.length) };
}

/** So many words may stand beside the names of the cards they mark. With more of them they tell something, and marking a card
 *  would lose the rest of it. */
const BESIDE = 7;
const tellsMore = (s: Sentence, kind: Kind, r: Reading | null): boolean =>
  r?.as === "mark" && s.words.length > [...r.ids, ...r.out].reduce((n, id) => n + sentence(optionOf(kind, id)?.title ?? "").words.length, BESIDE);

const TOWARDS = / (?:more|closer|nearer|rather|towards|toward|leaning|lean|اقرب|اكثر|اميل) /;
const MORE = phrases("more, a bit more, a little more, higher, further, اكثر, اكثر قليلا");
const LESS = phrases("less, a bit less, a little less, lower, not so much, اقل, اقل قليلا");
const MIDDLE = / (?:middle|between|halfway|half way|centre|center|balanced|both|neither|الوسط|المنتصف|بينهما) /;
const VERY = / (?:very|fully|completely|entirely|totally|all the way|right at|تماما|جدا|كليا) /;

function scale(s: Sentence, kind: Extract<Kind, { as: "scale" }>, draft: Draft): Reading | null {
  const last = kind.stops - 1;
  if (says(s, MORE)) return { as: "move", by: 1 };
  if (says(s, LESS)) return { as: "move", by: -1 };
  const names = (kind.names ?? []).map((n) => sentence(n).words.join(" "));
  const called = names.findIndex((n) => n !== "" && s.cores.includes(n));
  if (called >= 0) return value({ as: "scale", at: called });
  const choices = kind.ends.map((title, i) => ({ id: String(i), words: [title, ...sentence(title).words.filter((w) => isContent(w) && w.length > 2 && !sentence(kind.ends[1 - i]!).words.includes(w))] }));
  const ends = [...new Set(choicesNamed(s, askedOf(choices)).flatMap((n) => n.ids))];
  if (ends.length === 1 && !REFUSES.test(s.t)) {
    const end = Number(ends[0]) * last;
    if (TOWARDS.test(s.t) && !VERY.test(s.t)) {
      const from = draft.at ?? last / 2;
      return value({ as: "scale", at: end ? Math.min(last, Math.floor(from) + 1) : Math.max(0, Math.ceil(from) - 1) }, false);
    }
    return value({ as: "scale", at: end });
  }
  if (MIDDLE.test(s.t) && !REFUSES.test(s.t)) return value({ as: "scale", at: Math.round(last / 2) }, last % 2 === 0);
  const numbers = numbersIn(s.raw);
  return numbers.length === 1 && Number.isInteger(numbers[0]) && numbers[0]! >= 1 && numbers[0]! <= kind.stops && !REFUSES.test(s.t) ? value({ as: "scale", at: numbers[0]! - 1 }) : null;
}

const ROUGH = / (?:maybe|perhaps|probably|might|ربما|لعل) /;

function amount(s: Sentence, kind: Extract<Kind, { as: "amount" }>): Reading | null {
  const numbers = numbersIn(s.raw);
  if (numbers.length !== 1 || REFUSES.test(s.t)) return null;
  const n = /^\s*-\s*\d/.test(s.raw) ? -numbers[0]! : numbers[0]!;
  // out of the range it may be another unit: she shows what she understood instead of bending it
  const inside = n >= (kind.from ?? -Infinity) && n <= (kind.to ?? Infinity);
  return inside ? value({ as: "amount", amount: n }, !ROUGH.test(s.t)) : null;
}

function day(s: Sentence, today: string): Reading | null {
  if (REFUSES.test(s.t) || s.asks) return null;
  const found = dayIn(s.raw, today);
  return found ? value({ as: "day", day: found.day }, found.sure && !ROUGH.test(s.t)) : null;
}

const tidy = (reason: string) => reason.replace(/^[\s,.:;–-]+/, "").trim();

function yes(s: Sentence, kind: Extract<Kind, { as: "yes" }>, draft: Draft): Reading | null {
  // she has asked why: whatever they say now is the reason
  if (draft.yes !== null) return value({ as: "yes", yes: draft.yes, reason: s.raw });
  const side = (part: Sentence): boolean | null => {
    if (says(part, YES) || says(part, KEEP) || (kind.yes && sentence(kind.yes).cores.some((c) => part.cores.includes(c)))) return true;
    return says(part, NO) || (kind.no && sentence(kind.no).cores.some((c) => part.cores.includes(c))) ? false : null;
  };
  const whole = side(s);
  if (whole !== null) return value({ as: "yes", yes: whole });
  if (s.asks) return null;
  const why = BECAUSE.exec(s.raw) ?? BECAUSE_AR.exec(s.raw);
  const before = why?.[1] ? side(sentence(why[1])) : null;
  if (why && before !== null) return value({ as: "yes", yes: before, reason: tidy(why[2]!) });
  // "no, it is too dear": the first part answers, and the rest is why
  const first = /^([^,.:;،]+)[,.:;،–-]+\s*(.+)$/s.exec(s.raw);
  const said = first ? side(sentence(first[1]!)) : null;
  return said !== null ? value({ as: "yes", yes: said, reason: tidy(first![2]!) }) : null;
}

export interface Heard {
  text: string;
  step: Step;
  draft: Draft;
  /** What she has just asked them about: "you mean the kiln?" */
  offered: Value | null;
  today: string;
}

export function readAnswer({ text, step, draft, offered, today }: Heard): Reading {
  const s = sentence(text);
  if (!s.words.length) return { as: "nothing" };
  const kind = step.answer;
  // the reason is theirs, whatever words it has: only the ways out of the question are heard in it
  const reasoning = kind.as === "yes" && draft.yes !== null;

  if (offered) {
    if (says(s, YES) || says(s, KEEP)) return { as: "take" };
    if (says(s, NO)) return { as: "no" };
  }
  if (kind.as === "day") {
    // "tomorrow" is a day here, and "ask me tomorrow" is none
    const found = command(s) === "later" && s.words.length > 1 ? null : day(s, today);
    if (found) return found;
  }
  if (kind.as === "several" && says(s, THAT_IS_ALL)) return { as: "take" };
  const said = command(s);
  if (said) return { as: "do", what: said };
  if (kind.as === "words") {
    const m = order(read(s.raw, askedOf([])));
    return m && m.as === "do" && m.what !== "decide" ? m : says(s, HELLO) || says(s, THANKS) ? { as: "nothing" } : s.asks ? { as: "loose" } : value({ as: "words", text: s.raw });
  }

  const found =
    kind.as === "one" || kind.as === "compare"
      ? one(s, kind, offered?.as === "one" || offered?.as === "compare" ? (offered.id ?? undefined) : undefined)
      : kind.as === "several"
        ? several(s, kind)
        : kind.as === "scale"
          ? scale(s, kind, draft)
          : kind.as === "amount"
            ? amount(s, kind)
            : kind.as === "yes"
              ? yes(s, kind, draft)
              : null;
  if (step.own && tellsMore(s, kind, found)) return { as: "loose" };
  if (found) return found.as === "value" && found.value.as === "one" && optionOf(kind, found.value.id)?.closed !== undefined ? { ...found, sure: false } : found;
  if (reasoning) return { as: "loose" };
  // "yes" and "go on" take what is marked or moved to; where nothing is, she asks which
  if (says(s, YES) || says(s, KEEP) || says(s, ONWARD)) return { as: "take" };
  if (says(s, NOD) || says(s, THANKS) || says(s, HELLO)) return { as: "nothing" };
  const parts = partsOf(s);
  const last = parts.length > 1 ? command(parts.at(-1)!) : null;
  if (last && parts.slice(0, -1).every((p) => command(p) || says(p, YES) || says(p, NO) || says(p, NOD))) return { as: "do", what: last };
  return order(read(s.raw, askedOf([]))) ?? { as: "loose" };
}
