// Finding a setting by everyday words ("louder", "too small", "stop reading my mail"), in English and Arabic. Every
// word that says something is looked for in a setting's name, in the words people use for it and in what it says; a
// rare word weighs more than one that stands everywhere. Arithmetic only.

import type { Control } from "./model";

const MARKS = /[\u0300-\u036f\u064b-\u0655\u0670\u0640]/g;

/** One way of writing for what is written in several: no accents, no vowel signs, one alif. */
export const plain = (text: string): string =>
  text
    .normalize("NFKD") // an alif with its hamza falls apart into the alif and a mark
    .replace(/[\u2066-\u2069]/g, "")
    .replace(MARKS, "")
    .toLowerCase()
    .replace(/\u0629/g, "\u0647")
    .replace(/\u0649/g, "\u064a")
    .replace(/['\u2019]/g, "");

/** What is hung before an Arabic word ("and", "the", "for") and after it ("my", "your", "me", a plural, a case). */
const BEFORE = /^(?:\u0648|\u0641)?(?:\u0628|\u0643)?(?:\u0627\u0644|\u0644\u0644)/;
const AFTER = /(?:\u0646\u064a|\u0646\u0627|\u0647\u0627|\u0643\u0645|\u0627\u062a|\u0648\u0646|\u064a\u0646|\u0643|\u064a|\u0647|\u0627)$/;

/** A word without what is hung on it: in Arabic what is before and after, in English a plural or "-ing". */
function stem(word: string): string {
  if (/[\u0600-\u06ff]/.test(word)) {
    let own = word.replace(BEFORE, "");
    if (own.length < 3) return word;
    // twice at the most: "bother-you-me" loses both
    for (let i = 0; i < 2; i++) {
      const less = own.replace(AFTER, "");
      if (less.length >= 3) own = less;
    }
    return own.length >= 4 ? own.replace(/^\u0627/, "") : own; // "delete!" as "deletion"
  }
  const heard = word.replace(/ph/g, "f");
  for (const end of ["ing", "ies", "es", "ed", "er", "s"]) if (heard.endsWith(end) && heard.length - end.length >= 3) return heard.slice(0, -end.length);
  return heard.length > 3 ? heard.replace(/e$/, "") : heard; // "page" as "pages", "voice" as "voices"
}

export const wordsIn = (text: string): string[] => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Words that say nothing about what is meant. */
const EMPTY = new Set(
  wordsIn(
    "a an the my me i you your she her it its is are be to of for in on at and or not no so too very more less much can could would should want wants please do does dont don make made let lets get how what when where which who why this that with from by as if than then there i'm im just all any some between only turn on off add " +
    "في من على الى عن ان او هل ما لا لم لن هو هي انا اريد ان كيف متى اين هذا هذه ذلك التي الذي مع كل جدا اكثر اقل يكون تكون بعض ثم قد",
  ),
);

/** The words of a question that say something; all of them when none does. */
export function meant(question: string): string[] {
  const all = wordsIn(question);
  const some = all.filter((w) => !EMPTY.has(w));
  return [...new Set(some.length ? some : all)];
}

/** Whether two words differ by one letter: left out, put in, changed, or two changed places. */
export function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  if (x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1)) return true;
  return x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2);
}

/** A word shorter than this is not guessed at. */
const GUESS_FROM = 5;

/** How well one word of a question fits one word of a setting, 0 to 1. */
export function fits(asked: string, there: string): number {
  if (asked === there) return 1;
  const [a, b] = [stem(asked), stem(there)];
  if (a === b) return 0.92;
  if (asked.length >= 2 && there.startsWith(asked)) return 0.6 + 0.3 * (asked.length / there.length);
  if (a.length >= 4 && b.startsWith(a)) return 0.6;
  if (asked.length >= GUESS_FROM && there.length >= GUESS_FROM && asked[0] === there[0] && nearly(asked, there)) return 0.55;
  return 0;
}

/** A setting ready to be looked in: its everyday words, its name, and what else it says. */
export interface Entry {
  control: Control;
  parts: readonly (readonly [weight: number, words: readonly string[]])[];
}

export const indexOf = (all: readonly Control[], groupName: (c: Control) => string): Entry[] =>
  all.map((control) => ({
    control,
    parts: [
      [1, wordsIn(control.words)],
      [0.95, wordsIn(control.title)],
      [0.6, wordsIn(control.label ?? "")],
      [0.45, wordsIn(`${control.hint ?? ""} ${groupName(control)}`)],
      [0.4, wordsIn(`${control.value ?? ""} ${control.way.kind === "choice" ? control.way.options.map((o) => o.label).join(" ") : ""}`)],
    ],
  }));

export interface Hit {
  control: Control;
  score: number;
}

/** At least so much of what was asked, by weight, must be found, and one word of it must fit well. */
const ENOUGH = 0.42;
/** In a sentence most words tell a story. One that is an everyday word of only so few settings is enough by itself. */
const TELLING = { fit: 0.9, among: 6 };
/** What a word weighs that is found nowhere: it says little about what is meant. */
const UNHEARD = 1;
/** What is far behind the best answer is no answer. */
const BEHIND = 0.4;

/** What fits, the best first. */
export function find(question: string, entries: readonly Entry[]): Hit[] {
  const asked = meant(question);
  if (!asked.length || !entries.length) return [];
  const table = entries.map((e) => asked.map((word) => Math.max(0, ...e.parts.map(([weight, words]) => weight * Math.max(0, ...words.map((there) => fits(word, there)))))));
  const among = asked.map((_, i) => table.filter((row) => row[i]! > 0.35).length);
  const rare = among.map((heard) => (heard ? Math.log(1 + entries.length / (1 + heard)) : UNHEARD));
  const whole = rare.reduce((a, b) => a + b, 0) || 1;
  const hits = entries
    .map((e, i) => ({
      control: e.control,
      best: Math.max(...table[i]!),
      telling: table[i]!.some((fit, j) => fit >= TELLING.fit && among[j]! <= TELLING.among),
      score: table[i]!.reduce((sum, fit, j) => sum + fit * rare[j]!, 0) / whole,
    }))
    .filter((h) => h.telling || (h.score >= ENOUGH && h.best >= 0.4));
  const top = Math.max(0, ...hits.map((h) => h.score));
  return hits
    .filter((h) => h.score >= top * BEHIND)
    .sort((a, b) => b.score - a.score)
    .map(({ control, score }) => ({ control, score }));
}
