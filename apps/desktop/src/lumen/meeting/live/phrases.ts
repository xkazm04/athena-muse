// What a few words mean while two people talk: a nod, a "wait", a whole answer, a name, or a thought that goes
// on. Only the words are looked at here; how they sounded is the business of her ears. They are English words,
// because her ears know English and nothing else.

/** Without marks and capitals, to compare. */
export const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
export const wordsIn = (text: string) => plain(text).split(" ").filter(Boolean);

/** One to three small words that only say "I am with you". "Mum" is how a hummed "mhm" is written down. */
const NOD =
  /^(?:(?:mm+|m+h?m+|uh[- ]?huh|mhm|hm+|ah+|aha|oh|yeah|yep|yes|yup|ok|okay|right|sure|cool|nice|good|great|i see|i do|i know|i agree|it is|it does|that's right|that's true|makes sense|fair enough|got it|of course|exactly|true|wow|mum|mom|mamm?a)[\s,.!-]*){1,3}$/i;
const NOD_AT_THE_END = /(?:^|[\s,.?!])(?:yeah|yep|okay|ok|right|mm+-?h?m*|uh-?huh|mhm)[\s,.!?]*$/i;
const STOP = /\b(wait|stop|hold on|hang on|excuse me|one moment|one second|quiet|shush|enough|pause)\b/i;
const NO = /\b(no|nope|sorry|actually|hey|but)\b/i;
/** Short, and nothing is missing. */
const COMPLETE =
  /^(?:yes|yeah|yep|no|nope|ok|okay|sure|right|good|great|fine|later|skip|skip it|stop|wait|back|go back|you decide|you choose|decide for me|not now|not yet|never mind|thanks|thank you|hello|hi|hi there|please|exactly|correct|that's right|i (?:don't )?(?:think|hope|guess|suppose) so|done|next|go on|go ahead|carry on|continue|maybe|both|neither|why|what|hm+)[\s,.?!]*(?:(?:okay|yes|go on|go ahead|please|then|now|athena|that's right|thanks|thank you)[\s,.?!]*){0,3}$/i;
/** After these words something has to follow. */
const OPEN =
  /(?:\b(?:and|but|or|so|because|if|that|which|with|for|to|the|a|an|my|your|our|their|of|in|on|at|from|by|about|like|when|where|then|than|is|are|was|i|we|um+|uh+|er+|well|also|maybe|its|it's|i'd|i'm|i'll|let's)[\s,.…-]*|[,;:–—-]\s*|\.\.\.|…)$/i;

// Where a sentence was left in the middle. Small letters only, where the word could be a name or a letter:
// "plan A", Will and May.

/** No sentence ends in one of these. */
const NEVER_LAST = /\b(?:and|but|or|because|whether|than|the|an?|my|your|our|their|its|it's|let's|very|just|I'm|I'd|I'll|um+|uh+|er+)[\s,.…?–—-]*$/;
/** Somebody wants to do something, and the thing itself is missing: "I'd like to plan", "I need to find". */
const WITHOUT_ITS_THING =
  /\b(?:like|love|want|need|have|going|trying|hoping|planning|able) to (?:plant?|buy|sell|find|make|get|book|send|organi[sz]e|arrange|prepare|use|build|take|give|bring|tell|show|put|visit)[\s,.…–—-]*$/;
/** After these it often goes on, but not always: "Um, I think we should" was left, "Yes, I think we should." was not. */
const SELDOM_LAST =
  /\b(?:if|which|who|with|for|to|of|in|on|at|from|by|about|like|when|where|is|are|was|i|we|should|would|could|can|will|must|might|may|want|need|have|not|(?<!not )really|(?:is|was|think|hope) that|to (?:see|learn|start|finish|change|write))[\s,.…?–—-]*$/;
const SELDOM_LAST_IN_LONG = /\b(?:more|some|this|these|those)[\s,.…–—-]*$/;
/** What seems to be missing was said before: in a short answer, or earlier in the sentence ("all I want", "the one I was looking for"). */
const SHORT_ANSWER = /^(?:yes|yeah|yep|no|nope|sure|okay|not|if|as|that|what|whatever)\b/i;
const SAID_BEFORE = /\b(?:one|what|where|who|all|\w+thing|\w+body) (?:that )?(?:i|you|we|they|he|she|it)\b/i;
/** "Could you help me with": the scribe hears a question, and ends it with a question mark. */
const ASKS_FOR = /^(?:can|could|would|will|do|does|is|are|should)\b/i;
const QUESTION = /^(what|who|why|how|where|when|which|is|are|do|does|did|can|could|will|would|should)\b.*\?$/i;
/** A name, the way people say it: "Hi, I'm Radek." */
const NAMED =
  /^(?:(?:hi|hello|hey|well|oh|um+|uh+|yes|no|okay|so)[\s,.!]+)*(?:i'm|i am|it's|it is|my name is|my name's|my first name is|call me|you can call me|just call me|just|people call me|the name's|the name is|that's|that is)?\s*\p{Lu}[\p{L}'-]+(?:\s\p{Lu}[\p{L}'-]+)?[\s,.!]*$/iu;

export const nods = (text: string) => NOD.test(text);
export const endsInNod = (text: string) => NOD_AT_THE_END.test(text);
export const asksToStop = (text: string) => STOP.test(text);
export const objects = (text: string) => NO.test(text);
export const isComplete = (text: string) => COMPLETE.test(text);
export const goesOn = (text: string) => OPEN.test(text);
/** "Yes, but": whatever it sounded like, and whatever it answers, there is more to come. */
export const neverEnds = (text: string) => wordsIn(text).length > 1 && NEVER_LAST.test(text);
export const isQuestion = (text: string) => QUESTION.test(text);

/**
 * They stopped in the middle of a sentence, and are thinking about how it goes on. `whole`: how complete it
 * sounded, 0 to 1. That alone cannot tell: "I need a" was given 0.93, and "I think so." 0.01. So first the last
 * words are asked whether a sentence can end there at all, and the sound only where it can.
 *
 * Made after 228 sentences of made-up people: 51 of the 58 that broke off are waited for, most of the others were
 * written down as something else ("Can you find it?"). Of 20 it had never seen it was 12, and then "who" and "to
 * see" were added. None of the 190 whole ones became slower.
 */
export function brokenOff(text: string, whole: number): boolean {
  if (neverEnds(text)) return true;
  if (/!\s*$/.test(text) || (/\?\s*$/.test(text) && !ASKS_FOR.test(text))) return false;
  const n = wordsIn(text).length;
  if ((n < 7 && SHORT_ANSWER.test(text)) || SAID_BEFORE.test(text)) return false;
  if (WITHOUT_ITS_THING.test(text)) return true;
  return whole < 0.5 && ((n > 2 && SELDOM_LAST.test(text)) || (n > 4 && SELDOM_LAST_IN_LONG.test(text)));
}

/** Once the name is there, nothing more is to come. */
export function saysName(text: string): boolean {
  const said = text.replace(/[\s,.!]+$/, "");
  return NAMED.test(text) && !goesOn(said) && /(?:^|\s)\p{Lu}[\p{L}'-]*$/u.test(said);
}

/**
 * How many different, whole words there are. A sound that is cut off is often written down as the same word again
 * and again, or as single letters; and the last word may be the beginning of another ("I don't I don").
 */
export function differentWords(text: string): number {
  const all = [...new Set(wordsIn(text).filter((w) => w.length > 1 || /^[ai\d]$/.test(w)))];
  return all.filter((w, i) => i < all.length - 1 || !all.some((other) => other !== w && other.startsWith(w))).length;
}

/** Two parts of one thought as one text. `whole`: how complete the first part sounded (null: not known). */
export function joined(before: string, after: string, whole: number | null): string {
  if (!before || !after) return before || after;
  if (/[.!?…]$/.test(before) && (whole === null || whole >= 0.5)) return `${before} ${after}`;
  // the scribe ends each part with a full stop; here the thought went on
  const links = /^(?:and|but|or|so|because)\b/i.test(after);
  const capital = !links && /^(?:I\b|[A-Z]\w*[A-Z]|[A-Z][a-z]+ [A-Z])/.test(after); // "I", "ChatGPT", "New York"
  const rest = capital ? after : after.charAt(0).toLowerCase() + after.slice(1);
  return before.replace(/[.,!?…\s]+$/, "") + (links ? " " : ", ") + rest;
}
