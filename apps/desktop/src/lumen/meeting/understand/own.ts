// The question that is answered in the person's own words: their name. Nearly anything may be an answer there, so what is
// none has to be found first: a question, a joke, "I'd rather not say". And it may be corrected later on: "my name is
// Radim".

import { choose } from "./choice";
import { isLower, nameGiven, nameOf } from "./name";
import type { Sentence } from "./sentence";
import { ASKING, isContent } from "./small";
import type { Asked, Meaning } from "./types";

type Ask = (s: Sentence, asked: Asked) => Meaning | null;

// ---------- their name ----------

const KEEPS_IT =
  / (?:(?:not|don't|won't|never|rather not|prefer not to|do not|will not) (?:\S+ )?(?:want|wanna|like|tell|telling|say|saying|give|giving|going|share|sharing)|rather not|prefer not|(?:no|don't have a|do not have a|without a) name|none of your|not your business|(?:is|that's|it's) (?:private|personal|secret|a secret)|لن اقول|لا اريد ان اقول|الا اقول|(?:هذا|انه) سر) /;
const KEEPS_IT_ALONE = new Set(["none", "nobody", "no one", "anonymous", "secret", "it's a secret", "private", "personal", "no name", "guess", "nameless", "سر"]);
const SPELLS_IT = / (?:with|without) (?:a|an|the|one|two|double) [a-z] /;

const mayBeNamed = (s: Sentence): boolean => /^\p{Lu}[\p{L}\p{M}'’.-]*(?: \p{Lu}[\p{L}\p{M}'’.-]*){0,3}[.!?]?$/u.test(s.raw) && !ASKING.has(s.words[0] ?? "");
const corrected = (s: Sentence): Meaning => ({ kind: "fix", text: s.raw });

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
const soonAfter = (asked: Asked): boolean => asked.step === "engine" || !asked.choices.length;

/** Nobody gives a name of their own accord in more words than this. A longer text is a letter, with somebody's name in it. */
const TOLD_IN = 18;

/** The name is given, or put right, while something else is asked. */
export function renamed(s: Sentence, asked: Asked): Meaning | null {
  if (asked.step === "name" || s.words.length > TOLD_IN) return null;
  if (nameGiven(s.raw)) return corrected(s);
  const told = asked.step === "ears" ? INTRODUCES.exec(s.raw)?.[1] : asked.settled.includes("name") && soonAfter(asked) ? PUTS_RIGHT.exec(s.raw)?.slice(1).find(Boolean) : undefined;
  return told && !isLower(told) && nameOf(s.raw) && !choose(s, asked) ? corrected(s) : null;
}

