// Where a sentence names a choice: by what stands on its card, by another word for it, by its place in the row, or, when
// nothing else fits, by its sound. Naming is not choosing: "not Frost" names Frost, too. What was meant by it is decided
// in choice.ts.

import type { StepId } from "../kept";
import { placesIn } from "./places";
import { partsOf, plain, type Sentence } from "./sentence";
import { soundsLike } from "./sound";
import type { Asked, Choice } from "./types";
import { misheardWays, otherWays, type Way } from "./words";

export interface Named {
  /** The choices these words may mean: "British" is two of the voices. */
  ids: readonly string[];
  /** Its words: from the first to after the last. */
  from: number;
  to: number;
  by: "word" | "place" | "sound";
}

interface NamedWay extends Way {
  id: string;
}

const ARABIC = /[\u0621-\u064a]/;
/** What Arabic writes onto the front of a word: and, with, for, the. */
const ONTO = [/^[وف]/, /^[وف]?(?:[بك]?ال|لل)/, /^[وف]?[بلك]/];

/** The same word, also in the plural or with 's, and in Arabic with the small words that are written onto it. */
function same(said: string, want: string): boolean {
  if (said === want) return true;
  if (want.length > 2 && said.startsWith(want)) return /^(?:s|'s|es)$/.test(said.slice(want.length));
  if (!ARABIC.test(said)) return false;
  const bare = want.replace(/^ال/, "");
  return [said, ...ONTO.map((o) => said.replace(o, ""))].some((w) => w.length > 1 && (w === want || w === bare));
}

/** Every step's ways are put together once for its choices: a sentence is read again with every word that is heard. */
interface Known {
  step: StepId;
  ways: readonly NamedWay[];
  /** The same, each in one piece. */
  whole: ReadonlySet<string>;
}
const known = new WeakMap<readonly Choice[], Known>();

function knownOf(step: StepId, choices: readonly Choice[]): Known {
  const before = known.get(choices);
  if (before?.step === step) return before;
  const ways = choices
    .flatMap((c) => [...c.words.map((w) => ({ id: c.id, words: plain(w).split(" "), alone: false })), ...otherWays(step, c.id).map((w) => ({ id: c.id, ...w }))])
    // "Gmail" is a mailbox, but not where Gmail has a card of its own
    .filter((w) => w.words[0] && (w.words.length > 1 || !choices.some((c) => c.id !== w.id && c.id === w.words[0])));
  const now = { step, ways, whole: new Set(ways.map((w) => w.words.join(" "))) };
  known.set(choices, now);
  return now;
}

export const waysOf = (step: StepId, choices: readonly Choice[]): readonly NamedWay[] => knownOf(step, choices).ways;

/** The whole answer is what stands on a card, or another word for it. */
export const isCard = (s: Sentence, asked: Asked): boolean => {
  const { whole } = knownOf(asked.step, asked.choices);
  return s.cores.some((c) => whole.has(c));
};

/** Longer names win where two overlap: "First Athena" is nobody's first place. */
function longest(found: readonly Named[]): Named[] {
  const kept: Named[] = [];
  for (const f of [...found].sort((a, b) => b.to - b.from - (a.to - a.from))) if (!kept.some((k) => f.from < k.to && k.from < f.to)) kept.push(f);
  return kept.sort((a, b) => a.from - b.from);
}

const TAKES_BACK = new Set(["no", "nope", "nah", "wait", "sorry", "actually", "rather", "لا"]);
/** The whole answer. "Dark, or no, light" takes the first one back, and what comes after it is an answer of its own. */
function answers(s: Sentence): readonly string[] {
  const last = s.part.indexOf(s.part[s.part.length - 1]!);
  return TAKES_BACK.has(s.words[last - 1] ?? "") ? [...s.cores, ...partsOf(s).at(-1)!.cores] : s.cores;
}

/** Every place where one of these choices is named by its card or by another word for it. */
export function wordsNamed(s: Sentence, ways: readonly NamedWay[]): Named[] {
  const found = new Map<string, { ids: string[]; from: number; to: number; by: "word" }>();
  const whole = answers(s);
  for (const { id, words, alone } of ways) {
    if (alone && !whole.includes(words.join(" "))) continue;
    for (let from = 0; from + words.length <= s.words.length; from++) {
      if (!words.every((w, k) => same(s.words[from + k]!, w))) continue;
      // "no, light" asks for light, and "no light" for the night
      if (words[0] === "no" && words.length > 1 && s.part[from] !== s.part[from + 1]) continue;
      const to = from + words.length;
      const here = found.get(`${from} ${to}`);
      if (!here) found.set(`${from} ${to}`, { ids: [id], from, to, by: "word" });
      else if (!here.ids.includes(id)) here.ids.push(id);
    }
  }
  return longest([...found.values()]);
}

/**
 * The engine she waits for, while it still needs a program, a sign-in or a key (waiting.ts). The others can be named
 * then, but they do not stand on the page: there is no "second one".
 */
export function awaited({ step, choices, all }: Asked): string | null {
  const engines = step === "engine" ? (all?.engine ?? []) : [];
  const gone = engines.filter((e) => !choices.some((c) => c.id === e.id));
  return engines.length > 1 && gone.length === 1 ? gone[0]!.id : null;
}

/** The row begins on the right when the page is written from there. */
const fromRight = (choices: readonly Choice[]): boolean => choices.some((c) => c.words.some((w) => ARABIC.test(w)));

/** A bare number at the end is a place when something is taken: "I'll take two". */
const TAKEN = / (?:take|have|choose|pick|with|for|want|like|prefer|use|اريد|اختار) (?:\S+ )?\S+ (?:please )?$/;

/** "The second voice", while she asks about the light, is not the second light. */
const NOUNS: readonly (readonly [StepId, RegExp])[] = [
  ["voice", /^(?:voices?|accents?)$/],
  ["form", /^(?:forms?|shapes?|figures?)$/],
  ["light", /^(?:lights?|colours?|themes?)$/],
  ["engine", /^(?:engines?|minds?|models?)$/],
];
const ofAnother = (word: string | undefined, step: StepId): boolean => word !== undefined && NOUNS.some(([other, noun]) => other !== step && noun.test(word));

/** The choices a sentence names, in its order. */
export function choicesNamed(s: Sentence, asked: Asked): Named[] {
  const { choices, step } = asked;
  // the manner is a field, and has no first and no last; "that's me" stands below what she found out, and is none of it
  const row = step === "manner" || awaited(asked) ? [] : choices.filter((c) => c.id !== "right");
  const places = placesIn(s.words, row.length, fromRight(choices), TAKEN.test(s.t)).filter((p) => !ofAnother(s.words[p.to], step));
  return longest([...wordsNamed(s, waysOf(step, choices)), ...places.map((p): Named => ({ ids: [row[p.at]!.id], from: p.from, to: p.to, by: "place" }))]);
}

// ---------- by the sound ----------

/** What may stand around a name without being one. */
const AROUND = new Set(
  "i i'll i'd i'm we we'll let's let me you show see hear take want like love have try go going with for of the a an de to this that one voice please be is it it's and so oh um uh okay yes no no, yeah then now again give make choose pick prefer think would could can chome chomi somy".split(
    " ",
  ),
);

/** What stands where a name would: "I'll take the ..., please". Null when nothing does, or too much. */
function gap(words: readonly string[]): { from: number; to: number } | null {
  let from = 0;
  let to = words.length;
  while (from < to && AROUND.has(words[from]!)) from += 1;
  while (to > from && AROUND.has(words[to - 1]!)) to -= 1;
  return to > from && to - from <= 4 ? { from, to } : null;
}

/** Everyday words that sound like a name and are said for their own sake. */
const NO_GUESS = new Set("tonight today close clause heard below net stored".split(" "));
/** Where a name is worth guessing: she only shows it, plays it, or stands in it until the person says more. */
const GUESSED: ReadonlySet<StepId> = new Set<StepId>(["voice", "light", "form"]);

/** Another word that the ears are known to write for one of these names. */
export function misheard(s: Sentence, asked: Asked): Named | null {
  for (const c of asked.choices)
    for (const { words, alone } of misheardWays(asked.step, c.id)) {
      const at = s.words.findIndex((_, i) => words.every((w, k) => s.words[i + k] === w));
      if (at < 0) continue;
      const to = at + words.length;
      const around = s.words.filter((w, i) => (i < at || i >= to) && !words.includes(w));
      if (alone ? !around.length : around.every((w) => AROUND.has(w))) return { ids: [c.id], from: at, to, by: "sound" };
    }
  return null;
}

/** A choice whose name only sounds like what was written down. */
export function namedBySound(s: Sentence, asked: Asked): Named | null {
  const here = GUESSED.has(asked.step) && !s.words.some((w) => NO_GUESS.has(w)) ? gap(s.words) : null;
  // only what stands on the cards: with every other word for them, one ordinary word in twenty would sound like one
  const names = asked.choices.flatMap((c) => c.words.map((w) => ({ id: c.id, words: plain(w).split(" ") })));
  const id = here && soundsLike(s.words.slice(here.from, here.to), names);
  return here && id ? { ids: [id], ...here, by: "sound" } : null;
}
