// What the ears should know at a step: the names that are likely now, the short answers a very short sound may be, and
// whether a text already answers the question, so that no long quiet is needed after it.

import type { StepId } from "../kept";
import { areAmounts, SHOWN } from "./choice";
import { read } from "./read";
import { cap, sentence } from "./sentence";
import type { Asked, Meaning } from "./types";

/** They stand in every step: she may be spoken to, and an engine may be named at any time. */
const ALWAYS = ["Athena", "Claude", "ChatGPT"];
/** Said anywhere, in the form the ears write them. */
const ANYWHERE = ["Yes.", "No.", "Okay.", "Later.", "Back.", "Skip.", "Why?", "You choose.", "Go back.", "Say that again.", "Not now.", "Not sure.", "Wait.", "Stop.", "Shorter.", "Go on.", "Yes, please.", "No, thanks."];
const TRYING = ["This one.", "That one.", "Next.", "The next one.", "Another one.", "The other one.", "Keep it.", "I like it.", "Show me all."];
const PLACES = ["The first one.", "The second one.", "The third one.", "The fourth one.", "The fifth one."];
const OWN: Partial<Record<StepId, readonly string[]>> = {
  ears: ["Yes, listen.", "I'll type.", "You can listen."],
  pace: ["Ask me.", "You decide."],
  light: ["Dark.", "Bright.", "Make it dark."],
  manner: ["Kinder.", "Warmer.", "Plainer.", "Shorter.", "Longer.", "This is right."],
  candour: ["Push back.", "Say it once.", "Go along."],
  hear: ["We talk.", "Only text."],
  twin: ["That's me.", "Shorter.", "Warmer."],
};
/** The ears compare a sound with every one of these. */
const MOST = 60;

const ONES = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
/** "$20" stands on the card, and nobody says it like that. */
function spoken(id: string): string[] {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1 || n > 99) return [];
  const ten = TENS[Math.floor(n / 10) - 2];
  return [cap(ten ? `${ten} ${ONES[(n % 10) - 1] ?? ""}`.trim() : ONES[n - 1]!)];
}

const asWritten = (label: string): string => (/[.!?؟]$/.test(label) ? label : `${label}.`);
const words = (s: string): number => s.trim().split(/\s+/).length;

export interface Leaning {
  /** Words the ears write more readily. */
  names: string[];
  /** Whole short answers. */
  short: string[];
  /** A person's name is coming. */
  person?: boolean;
}

export function expected(asked: Asked): Leaning {
  const amounts = areAmounts(asked);
  const labels = asked.choices.flatMap((c) => (amounts ? spoken(c.id) : [...c.words]));
  const name = asked.step === "name";
  // the nine places of the manner field have no names of their own
  const cards = asked.step === "manner" ? [] : labels;
  const names = [...new Set([...ALWAYS, ...(asked.step === "engine" ? ["OpenAI", "Anthropic"] : []), ...cards])];
  const short = [
    ...cards.filter((l) => words(l) <= 4).map(asWritten),
    ...(amounts ? cards.map((l) => `${l} dollars.`) : []),
    ...(OWN[asked.step] ?? []),
    ...(SHOWN.has(asked.step) ? TRYING : []),
    ...(asked.choices.length > 2 && asked.step !== "manner" ? PLACES.slice(0, asked.choices.length) : []),
    ...ANYWHERE,
  ];
  return { names, short: [...new Set(short)].slice(0, MOST), ...(name ? { person: true } : {}) };
}

/** The sentence is still under way: it ends in the middle of a thought, or "twenty" may become "twenty five". */
const UNDER_WAY =
  /(?:[,;:…–-]|\b(?:and|but|or|so|because|if|when|that|which|who|with|without|to|for|of|in|on|at|by|from|than|like|as|the|a|an|my|your|our|this is|it's|is|are|was|i|i'm|i'd|i'll|you|we|we'd|we're|not|no,|maybe|um+|uh+|er+|hmm+|well|actually|also|then|just|let's|let me|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|و|او|لكن|لان|اذا|ان))\s*$/iu;
/** Another step's words mean what they mean, however long the quiet after them. */
const ANSWERS: ReadonlySet<Meaning["kind"]> = new Set<Meaning["kind"]>(
  ["pick", "many", "keep", "next", "previous", "all", "decide", "later", "back", "skip", "repeat", "shorter", "wait", "hush", "quiet", "speak", "deaf", "listen", "go", "no"],
);

/** This already answers the question. A name, a wish and a question may always go on, so they never do. */
export function counts(text: string, asked: Asked): boolean {
  if (UNDER_WAY.test(text.trim().replace(/[.!?]+$/, "")) && !/[.!?]\s*$/.test(text.trim())) return false;
  const m = read(text, asked);
  if (ANSWERS.has(m.kind)) return true;
  // at the signature a yes changes nothing, and somebody may still be asking
  if (m.kind === "yes") return asked.step !== "sign" && asked.choices.length > 0;
  return m.kind === "ask" && m.about !== null && !asked.choices.length && !asked.can.back && !asked.can.later && sentence(text).words.length > 2;
}
