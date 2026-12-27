// While she waits for what only the person can do: a program, a sign-in, a key of their own. She has no mind yet that
// could help, so whoever is stuck there must be understood here. And what is said then speaks of the one she waits
// for: "it's already on this computer" and "it's a Claude key" choose no other engine.

import { awaited, choicesNamed, waysOf, wordsNamed } from "./named";
import type { Sentence } from "./sentence";
import { isContent, REFUSES } from "./small";
import type { Asked, Meaning } from "./types";

/** What she waits for: a program with its sign-in, or a key. Null at every other question. */
export function waitsFor(asked: Asked): "program" | "key" | null {
  const one = awaited(asked);
  // "whose key is it?" comes before the key itself
  if (one === "key" || (asked.step === "engine" && asked.choices.some((c) => c.id === "anthropic"))) return "key";
  return one ? "program" : null;
}

/** It does not work, or they do not know how it is done. */
const STUCK =
  / (?:(?:doesn't|does not|didn't|did not|won't|will not|isn't|is not|not) (?:\S+ )?(?:work|working|worked|start|starting|open|opening|happen|happening|found|recognized)|nothing (?:happens|happened|is happening|works)|stuck|errors?|fails|failed|broken|lost|forgot|forgotten|expired|(?:can't|cannot|couldn't|unable to)(?! (?:i|you|we|wait) )|(?:don't know|no idea) (?:how|what|where)|help|terminal|commands?|what (?:do|should|must|can) i(?: have to| need to)? (?:do|type|run|open)|what now|(?:how|where) (?:do|can|should|must) i|how (?:does|do) (?:it|this|that)|how to|(?:can|could|will|would|can't) you (?:\S+ )?(?:do|install|open|sign|run|start|type|get|help)) /;
/** Not yet, and they are at it. */
const AT_IT =
  / (?:not (?:\S+ )?(?:yet|ready|done|finished)|(?:have|got) (?:it|that|one) yet|almost|nearly|still|working on it|doing it|in progress|(?:i'm|it's|i am|it is) (?:\S+ )?(?:installing|downloading|loading|updating|signing in|logging in|starting)) /;
const THIS_ONE = "(?:(?:a|an|any|my|the) )?(?:it|that|this|one|any|either|key|account|plan|subscription)(?: (?:account|plan|subscription|one|here|anymore|at all|though|sorry|please|then))* $";
const HAS_NONE = new RegExp(` (?:(?:don't|do not|haven't|won't|never) (?:\\S+ )?(?:have|got|own|use|used|want|like|need)|(?:have|got) no) ${THIS_ONE}`);
const NOT_THIS = new RegExp(`^ (?:(?:but|well|sorry|so|and|oh|please) )*(?:no|not|without) ${THIS_ONE}`);
const HAS_IT = / (?:have|got|already) /;
const ANOTHER = / (?:(?:another|other|different|wrong) (?:engines?|ones?|minds?|models?|programs?)|the (?:others|engines|list|choices)) $/;
/** "It's already on this computer": the program, and not a model that runs there. */
const COMPUTER = "(?:on|in) (?:this|my)(?: own)? (?:computer|machine|laptop|mac|pc)";
const IS_HERE = new RegExp(` (?<!(?:run|use|take|try|start|put|keep) )(?:it|it's|that's|that)(?: \\S+){0,2} ${COMPUTER} |^ ${COMPUTER} $`);
/** "The key is from Claude", "my key is on this computer". */
const OF_THE_KEY = / keys? | (?:it's|it is) from | from (?:claude|anthropic|chatgpt|openai) /;
const NO_KEY = / (?:without|no|not|forget|instead of|rather than|don't|than) (?:\S+ ){0,2}?keys? /;

/** What is said about the one she waits for, or null when it is about something else. */
export function waited(s: Sentence, asked: Asked): Meaning | null {
  const what = waitsFor(asked);
  if (!what) return null;
  if (STUCK.test(s.t)) return { kind: "ask", about: what === "key" ? "key" : "how" };
  if (s.asks) return null;
  if (ANOTHER.test(s.t)) return { kind: "back" };
  const one = awaited(asked);
  if (!one) return HAS_NONE.test(s.t) ? { kind: "back" } : null;
  const names = wordsNamed(s, waysOf("engine", asked.all?.engine ?? []));
  const its = names.find((n) => n.ids.includes(one));
  const t = its ? ` ${[...s.words.slice(0, its.from), "it", ...s.words.slice(its.to)].join(" ")} ` : s.t;
  const refuses = s.words.some((w) => REFUSES.has(w));
  const here = IS_HERE.test(s.t) || IS_HERE.test(t);
  if (here && !refuses) return what === "key" ? { kind: "repeat" } : { kind: "pick", id: "there", sure: 0.9 };
  if (AT_IT.test(t)) return { kind: "wait" };
  if (HAS_NONE.test(t) || NOT_THIS.test(t)) return { kind: "no" };
  if (what === "key" && OF_THE_KEY.test(s.t)) return NO_KEY.test(s.t) ? null : { kind: "repeat" };
  const there = choicesNamed(s, asked).filter((n) => n.ids.includes("there"));
  if (names.length > 1 || (!its && !there.length && !here)) return null;
  if (s.words.some((w, i) => isContent(w) && ![...names, ...there].some((n) => i >= n.from && i < n.to))) return null;
  // "Ollama is running" is what she waits for. "It isn't installed", or the name alone: she says again what it needs
  return !refuses && (there.length || HAS_IT.test(t)) ? { kind: "pick", id: "there", sure: 0.9 } : { kind: "repeat" };
}
