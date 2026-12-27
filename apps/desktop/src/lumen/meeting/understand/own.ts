// The two questions that are answered in the person's own words: their name, and what they want off their mind. Nearly
// anything may be an answer there, so what is none has to be found first: a question, a joke, "I'd rather not say". And
// both may be corrected later on: "my name is Radim", "I meant the garden".

import { choose } from "./choice";
import { choicesNamed } from "./named";
import { isLower, nameGiven, nameOf } from "./name";
import type { StepId } from "../kept";
import { NOD, says } from "./phrases";
import type { Sentence } from "./sentence";
import { ASKING, isContent, isSmall } from "./small";
import { tellsOfHer } from "./tells";
import type { Asked, Meaning } from "./types";
import { pictureOf, REMARK, shorten, WANTS } from "./wish";
import { aboutOf } from "./questions";

type Ask = (s: Sentence, asked: Asked) => Meaning | null;

// ---------- their name ----------

const KEEPS_IT =
  / (?:(?:not|don't|won't|never|rather not|prefer not to|do not|will not) (?:\S+ )?(?:want|wanna|like|tell|telling|say|saying|give|giving|going|share|sharing)|rather not|prefer not|(?:no|don't have a|do not have a|without a) name|none of your|not your business|(?:is|that's|it's) (?:private|personal|secret|a secret)|لن اقول|لا اريد ان اقول|الا اقول|(?:هذا|انه) سر) /;
const KEEPS_IT_ALONE = new Set(["none", "nobody", "no one", "anonymous", "secret", "it's a secret", "private", "personal", "no name", "guess", "nameless", "سر"]);
const SPELLS_IT = / (?:with|without) (?:a|an|the|one|two|double) [a-z] /;

const mayBeNamed = (s: Sentence): boolean => /^\p{Lu}[\p{L}\p{M}'’.-]*(?: \p{Lu}[\p{L}\p{M}'’.-]*){0,3}[.!?]?$/u.test(s.raw) && !ASKING.has(s.words[0] ?? "");
const corrected = (s: Sentence): Meaning => ({ kind: "fix", what: "name", text: s.raw });

/** What an answer to "What should I call you?" means, or to "Did I get that right?" when there are two cards. */
export function answeredName(s: Sentence, asked: Asked, small: Meaning | null, question: Ask): Meaning {
  const again = asked.choices.length > 0;
  if (small && small.kind !== "yes" && small.kind !== "no") return small;
  if (KEEPS_IT.test(s.t) || s.cores.some((c) => KEEPS_IT_ALONE.has(c))) return { kind: "later" };
  const called = nameOf(s.raw);
  if (!small && called && (!s.asks || mayBeNamed(s) || nameGiven(s.raw))) {
    // "Yes, it's Radek" agrees, whatever comes after it
    if (again && /^ (?:yes|yeah|yep|نعم) /.test(s.t)) return { kind: "yes" };
    return again ? corrected(s) : { kind: "name", ...called };
  }
  if (small) return small;
  if (again && SPELLS_IT.test(s.t)) return { kind: "no" };
  return question(s, asked) ?? (s.words.some(isContent) ? { kind: "said" } : { kind: "nothing" });
}

/** "I'm Radek", in the middle of something else: only with a large letter, because "I'm sceptical" is no name. */
const INTRODUCES = /(?:^|[,.!]\s*)(?:i'm|i am|i’m|it's|it’s|it is|this is)\s+(\p{Lu}[\p{L}\p{M}'’-]+)(?:\s+(\p{Lu}[\p{L}\p{M}'’-]+))?\s*(?:[,.!]|$)/iu;

/** "No, it's Radim", "it's Radim, not Radik": she has just said it wrongly. */
const PUTS_RIGHT = /^(?:(?:no|nope|sorry|actually|wait|not quite)[\s,.!]+)+(?:it's|it’s|it is|i'm|i’m|i am)\s+(\p{Lu}[\p{L}\p{M}'’-]+)\s*[.!]?$|(?:it's|it’s|it is|i'm|i’m|i am)\s+(\p{Lu}[\p{L}\p{M}'’-]+)[\s,]+not\s+\p{Lu}/iu;
/** Later on "no, it's Emma" is about a voice. */
const soonAfter = (asked: Asked): boolean => asked.step === "wish" || asked.step === "engine" || !asked.choices.length;

/** Nobody gives a name of their own accord in more words than this. A longer text is a letter, with somebody's name in it. */
const TOLD_IN = 18;

/** The name is given, or put right, while something else is asked. */
export function renamed(s: Sentence, asked: Asked): Meaning | null {
  if (asked.step === "name" || s.words.length > TOLD_IN) return null;
  if (nameGiven(s.raw)) return corrected(s);
  const told = asked.step === "ears" ? INTRODUCES.exec(s.raw)?.[1] : asked.settled.includes("name") && soonAfter(asked) ? PUTS_RIGHT.exec(s.raw)?.slice(1).find(Boolean) : undefined;
  return told && !isLower(told) && nameOf(s.raw) && !choose(s, asked) ? corrected(s) : null;
}

// ---------- what they want off their mind ----------

const wished = (s: Sentence, asks: boolean): Meaning => ({ kind: "wish", text: s.raw, short: shorten(s.raw), picture: pictureOf(s.raw), ...(asks ? { asks: true } : {}) });

const PRIVATE = / (?:none of your (?:business|concern)|not your business|(?:is|that's|it's) (?:private|personal|secret|a secret)|(?:rather|better) not (?:say|tell|talk)|don't want to (?:say|tell you|talk about it)|(?:won't|not going to) tell you|not telling you) /;
/** The whole of it is a wish, too, even if she can only ask for a part. */
const EVERYTHING = new Set(["everything", "just everything", "all of it", "all of that", "كل شيء"]);
/** They want to be left in peace, and that is no project. */
const AWAY = new Set(["go away", "leave me alone", "get lost", "leave me in peace", "fuck off", "fuck you", "piss off", "bye", "goodbye", "bye bye", "ciao", "exit", "quit", "close"]);
/** "No, the garden": what comes after the no. */
const NO_FIRST = /^(?:(?:no|nope|nah|wrong|sorry|actually|wait|almost|not (?:that|quite|exactly))[\s,.!:;–-]+)+(?=\S)/iu;

/** What an answer to "What would you like off your mind?" means. A card is taken only by its own words or its place. */
export function answeredWish(s: Sentence, asked: Asked, small: Meaning | null, question: Ask): Meaning {
  if (s.cores.some((c) => EVERYTHING.has(c))) return wished(s, false);
  if (small) return small;
  if (PRIVATE.test(s.t)) return { kind: "later" };
  if (says(s, NOD)) return { kind: "nothing" };
  if (s.cores.some((c) => AWAY.has(c))) return { kind: "said" };
  const place = choicesNamed(s, asked).find((n) => n.by === "place");
  const own = s.words.some((w, i) => !isSmall(w) && !(place && i >= place.from && i < place.to));
  if (!own) return choose(s, asked) ?? question(s, asked) ?? { kind: "nothing" };
  if ((REMARK.test(s.t) || tellsOfHer(s)) && !WANTS.test(s.t)) return question(s, asked) ?? { kind: "said" };
  const wants = WANTS.test(s.t);
  const asks = s.asks && !wants ? question(s, asked) : null;
  // about her, or this page: that gets its answer first. Any other question may well be the wish itself, and is read back
  if (asks?.kind === "ask" && (asks.about || / (?:you|your|you're|athena) /.test(s.t))) return asks;
  if (!s.asks && (!wants || / (?:want|like) to know /.test(s.t)) && aboutOf(s, asked.step) && question(s, asked)) return question(s, asked)!;
  const instead = s.raw.replace(NO_FIRST, "");
  if (asked.choices.length === 2 && instead !== s.raw) return { kind: "fix", what: "wish", text: instead };
  return wished(s, s.asks && !wants);
}

const NEW_WISH = /(?:^|[,.!]\s*|\b)(?:(?:change|correct|fix|replace) (?:my|the) (?:wish|project)(?: to| into| with)?|(?:my|the) (?:wish|project) (?:is|should be|was)(?: (?:actually|really|not))?)[\s:,-]+(\S.*)$/iu;
const MEANT = /^(?:(?:no|nope|sorry|wait|actually|oh|well|um|not that)[\s,.!-]+)*(?:i|what i) (?:meant|mean|said|meant to say)(?: (?:was|is))?[\s:,-]+(\S.*)$/iu;
/** So soon after it, "I meant" can only be about the wish. */
const SOON: ReadonlySet<StepId> = new Set<StepId>(["wish", "engine", "sign"]);

/** They were understood wrongly, or want something else now. */
export function rewished(s: Sentence, asked: Asked): Meaning | null {
  if (asked.step === "wish" ? asked.choices.length !== 2 : !asked.settled.includes("wish")) return null;
  // at the signature the paper with the wish lies on the table; without a way back it is another question of hers
  const soon = SOON.has(asked.step) && (asked.step !== "sign" || asked.can.back) && !choose(s, asked);
  const text = NEW_WISH.exec(s.raw)?.[1] ?? (soon ? MEANT.exec(s.raw)?.[1] : undefined);
  return text && s.words.some(isContent) ? { kind: "fix", what: "wish", text } : null;
}
