// What a sentence means at this moment. It is read in one order: what stands on a card, what can be said at any time,
// several things in one breath, the small phrases ("later", "the next one"), a choice inside a longer sentence, a
// question, a greeting, and last a guess by the sound. The rule that decides every doubt: nobody is taken to have
// chosen what they did not choose, and there is no meaning that signs.

import { amounted, choose, CORRECTS, guessed, hinted, known, REQUEST, SHOWN } from "./choice";
import { moved, placeCalled } from "./manner";
import { several } from "./many";
import { nameOf } from "./name";
import { choicesNamed, isCard, wordsNamed, waysOf } from "./named";
import { doubts, ordered, waits } from "./orders";
import { ALL, BACK, DECIDE, DISLIKE, HELLO, KEEP, LATER, NO, NOD, ONWARD, OTHER, phrases, PRAISE, PREVIOUS, says, SEND, SKIP, SKIP_ALL, THANKS, YES } from "./phrases";
import { answeredName, answeredWish, renamed, rewished } from "./own";
import { aboutOf, wantsToKnow } from "./questions";
import { revisited } from "./revisit";
import { partsOf, sentence, type Sentence } from "./sentence";
import { ADMIRES, DEPENDS, isContent, isSmall, LIGHT, REFUSES, SEES } from "./small";
import type { Asked, Meaning } from "./types";
import { waited, waitsFor } from "./waiting";

const NOTHING: Meaning = { kind: "nothing" };

/** Nothing is asked: there is nothing to choose, and nothing that could be put off. */
const talking = (asked: Asked): boolean => !asked.choices.length && !asked.can.back && !asked.can.later && !asked.can.decide;

/** Her first question about what is on their mind: it can be put off, so there is no paper to sign, and any answer is their own words. */
const openQuestion = (asked: Asked): boolean => asked.step === "sign" && !asked.choices.length && asked.can.later;

// ---------- the small phrases ----------

const NEXT = phrases("next, next please, onwards, and then, then what, التالي, التاليه");
/** "A key" is heard as "okay" now and then (2 of 20 clips), and "okay" would be a yes to another engine. */
const LIKE_A_KEY = phrases("okay");

/** "Skip the twin", "skip the voices": the question that is open, by its name. */
const SKIPS = /^(?:skip|leave out|without) (?:the|this|that|my|your)(?: \S+){1,2}$/;
const skips = (s: Sentence): boolean => says(s, SKIP) || (s.cores.some((c) => SKIPS.test(c)) && !s.words.some(isContent));

/** "I want to see all the forms": every one of them, one after the other. */
const SEES_ALL = / (?:all|every|each|everything|others|rest) /;
/** "Can you see everything?" and "do you listen all the time?" ask about her. */
const SHE_SEES = / you (?:\S+ )?(?:see|watch|look|hear|listen) /;
const seesAll = (s: Sentence): boolean => SEES_ALL.test(s.t) && s.words.some((w) => SEES.has(w)) && !s.words.some((w) => isContent(w) || REFUSES.has(w));

/** They have no plan and no key: there is an answer to that. */
const LACKS =
  / (?:(?:don't|do not|haven't) (?:(?!know |mind |care |understand )\S+ )?(?:(?:have|got|own|use|want|pay for) )?(?:any|one|it|that|these|them|those|an|a|either)(?: of (?:these|those|them))?(?: (?:account|plan|plans|subscription|key|one))?|no (?:account|plan|subscription)|(?:none|neither) of (?:these|those|them)) $/;

/** "And if I don't have any of them?" lacks them just as much; "what if I don't take one?" does not. */
const AND_WITHOUT = / if i (?:don't|haven't) (?:have|got|own) (?:any|one|either)(?: of (?:these|those|them))? $/;

const MAYBE = / (?:maybe|perhaps|possibly|ربما) /;
/** Yes, with something that is being tried, keeps it. "Beautiful" is no yes: she asks whether to keep it. */
function agreed(s: Sentence, asked: Asked): Meaning | null {
  const tried = asked.tried !== undefined;
  if (says(s, KEEP)) return tried && MAYBE.test(s.t) ? { kind: "said", as: "praise" } : { kind: "keep" };
  if (tried && says(s, PRAISE)) return { kind: "said", as: "praise" };
  // a question never opens the microphone: "can you do that for me?"
  if (!says(s, YES) || (asked.step === "ears" && s.asks)) return null;
  if (tried) return { kind: "keep" };
  if (asked.suggested !== undefined && asked.choices.some((c) => c.id === "key") && s.cores.every((c) => LIKE_A_KEY.has(c))) return { kind: "pick", id: asked.suggested, sure: 0.5, first: true };
  return { kind: "yes" };
}

/** Not this one, or simply no. */
function disagreed(s: Sentence, asked: Asked): Meaning | null {
  if (!says(s, NO) && !says(s, DISLIKE)) return null;
  return asked.tried !== undefined && asked.step !== "manner" ? { kind: "next" } : { kind: "no" };
}

/** "The other one": of two, the one that is not meant so far. */
function other(asked: Asked): Meaning {
  const now = asked.tried ?? asked.suggested;
  if (asked.choices.length === 2 && now !== undefined) return { kind: "pick", id: asked.choices.find((c) => c.id !== now)!.id, sure: 0.7 };
  return asked.tried !== undefined ? { kind: "previous" } : { kind: "said" };
}

/** "Something else", where there is only a yes and a no, is a no. */
const yesOrNo = (asked: Asked): boolean => asked.choices.length === 2 && asked.choices.every((c) => c.id === "yes" || c.id === "no");

/** A yes there lets her read what they wrote to others, and "go on" is no such yes. */
const opensMail = (asked: Asked): boolean => asked.choices.some((c) => c.id === "paste");

/** A whole answer that is one of the phrases. */
function phrase(s: Sentence, asked: Asked): Meaning | null {
  const shown = SHOWN.has(asked.step);
  // "whatever you like" is one of the two cards there
  if (says(s, DECIDE)) return asked.step === "pace" && asked.choices.some((c) => c.id === "auto") ? { kind: "pick", id: "auto", sure: 0.9 } : { kind: "decide" };
  if (shown && says(s, OTHER)) return { kind: "next" };
  if (says(s, LATER)) return { kind: "later" };
  if (says(s, SKIP_ALL)) return { kind: "skip", all: true };
  if (skips(s)) return { kind: "skip" };
  if (says(s, BACK)) return { kind: "back" };
  if (says(s, PREVIOUS)) return other(asked);
  if (says(s, OTHER) && yesOrNo(asked)) return { kind: "no" };
  if (says(s, OTHER)) return (asked.choices.length < 2 || waitsFor(asked)) && asked.can.back ? { kind: "back" } : { kind: "next" };
  if (!(s.asks && SHE_SEES.test(s.t)) && (says(s, ALL) || (shown && seesAll(s)))) return shown ? { kind: "all" } : { kind: "repeat" };
  const answer = agreed(s, asked) ?? disagreed(s, asked);
  if (answer) return answer;
  if (asked.step === "sign" && says(s, SEND)) return { kind: "yes" };
  if (asked.step === "engine" && (s.asks ? AND_WITHOUT : LACKS).test(s.t)) return { kind: "no" };
  if (says(s, ONWARD)) {
    const next = says(s, NEXT);
    if (shown) return next ? { kind: "next" } : { kind: "next", onward: true };
    return next ? { kind: "skip" } : opensMail(asked) ? { kind: "said" } : { kind: "yes", onward: true };
  }
  return null;
}

/** It says nothing by itself. */
const empty = (s: Sentence): boolean => says(s, NOD) || says(s, THANKS) || says(s, HELLO) || s.words.every((w) => LIGHT.has(w));
const WEAK: ReadonlySet<Meaning["kind"]> = new Set<Meaning["kind"]>(["yes", "no", "said"]);

/** "I don't know, you choose", "no, not that one, the next one": every part is a phrase, and the last one counts. */
function phraseInParts(s: Sentence, asked: Asked): Meaning | null {
  const parts = partsOf(s);
  // "this one or the first" is no answer yet
  if (parts.length < 2 || parts.some((p) => choicesNamed(p, asked).length)) return null;
  const said = parts.map((p) => phrase(p, asked));
  if (parts.some((p, i) => !said[i] && !empty(p))) return null;
  const all = said.filter((m) => m !== null);
  return all.find((m) => m.kind === "decide") ?? all.filter((m) => !WEAK.has(m.kind)).at(-1) ?? all.at(-1) ?? null;
}

/** "Choose something nice" leaves it to her. At the pace "you choose" is a card, and has been looked for already. */
const SOMETHING_NICE = /^ (?:(?:please|just|okay|well|then|yes) )*(?:choose|pick|take|find) (?:something|anything)(?: (?:nice|good|pretty|beautiful|lovely|cool|that fits|that suits me|you like|for me|please|then))+ $/;
const leavesIt = (s: Sentence, asked: Asked): boolean =>
  !s.asks && (SOMETHING_NICE.test(s.t) || (asked.step !== "pace" && (YOU_CHOOSE.test(s.t) || says(partsOf(s).at(-1)!, DECIDE))));
const YOU_CHOOSE = / (?:you|you'll|you'd|please|better|just) (?:can |could |should |may |have to |just |better |simply )?(?:choose|decide|pick)(?: (?:it|that|this|one|something|for|me|us|the|best|right|what|you|like|want|think|is))* $/;

// ---------- one step ----------

/** "In short, yes" does not ask for less. */
const IN_SHORT = /^ in short (?:yes|no|okay|this|that|i|you) /;

/** The point of the manner field moves; "I'll take plain and short" keeps it there. */
function pointed(s: Sentence, asked: Asked): Meaning | null {
  if (asked.step !== "manner" || !asked.choices.length || IN_SHORT.test(s.t)) return null;
  const from = asked.tried ?? asked.now?.manner;
  const to = (id: string): Meaning => ({ kind: "pick", id, sure: 0.9, ...(/ (?:i'll take|i take|i choose|i'll choose|i pick|i'll pick|i'll go with|i go with|go with|let's take) /.test(s.t) ? {} : { first: true }) });
  const place = placeCalled(s, asked.choices, from);
  if (place) return to(place);
  if (s.asks && !REQUEST.test(s.t) && !/ (?:how|what) about /.test(s.t)) return null;
  const whole = moved(s.words, from);
  if (whole?.whole && !CORRECTS.test(s.t)) return to(whole.id);
  let now = from;
  let went = false;
  for (const part of partsOf(s)) {
    const move = moved(part.words, now);
    if (move?.whole) {
      now = move.id;
      went = true;
    } else if (!phrase(part, asked) && !empty(part)) return null;
  }
  return went && now !== undefined ? to(now) : null;
}

/** What stands on a card, or another word for it, and nothing else. */
function card(s: Sentence, asked: Asked): Meaning | null {
  if (asked.step === "manner" || !isCard(s, asked)) return null;
  const m = choose(s, asked);
  return m?.kind === "pick" ? m : null;
}

/** "What's a mind?", "can't you think by yourself?": she has just asked for one, and says why she needs it. */
const MIND = / (?:what(?:'s| is| does| do you mean by) (?:a |an |the |your )?(?:mind|engine|model|brain)(?! server)|(?:can't|don't|why can't) you think (?:by|for) yourself|without (?:a|an) (?:mind|engine|model)) /;

/** "Something free", "I don't want to pay": there is an answer to that, too. */
const COSTS = / (?:(?<! feel )free|cheap|cheaper|cheapest|expensive|costs? (?:me )?(?:money|a lot|too much|nothing)|(?:don't|do not|won't|can't|not|never) (?:\S+ ){0,2}?(?:pay|spend|afford)) /;

/** Companies whose models she cannot think with. "I use Gemini" wants an answer as much as "can I use Gemini?". */
const ELSEWHERE = / (?:gemini|grok|copilot|perplexity|bard|xai) /;

/** A question, and which of her answers fits. */
function question(s: Sentence, asked: Asked): Meaning | null {
  if (asked.step === "engine" && COSTS.test(s.t)) return { kind: "ask", about: "cost" };
  if (asked.step === "engine" && ELSEWHERE.test(s.t)) return { kind: "ask", about: "others" };
  if (!wantsToKnow(s)) return null;
  if (asked.step === "engine" && MIND.test(s.t)) return { kind: "ask", about: "why" };
  const named = wordsNamed(s, waysOf(asked.step, asked.choices));
  const isName = (i: number) => named.some((n) => i >= n.from && i < n.to);
  // "Claude or ChatGPT?"
  if (/ (?:or|او) /.test(s.t) && new Set(named.flatMap((n) => n.ids)).size > 1 && !s.words.some((w, i) => isContent(w) && !isName(i))) return { kind: "ask", about: "which" };
  return { kind: "ask", about: aboutOf(s, asked.step, isName) };
}

/** "I like your voice" is a compliment. Whether it is to be kept, she has to ask. */
const LIKES_HER = / (?:like|love|liked|loved) (?:your|the|that|how you) (?:voice|form|shape|look|looks|accent|sound|face|colours?|style) /;

/** "Be funny" and "something nice" want something. */
const WANTS_IT = /^ (?:(?:please|just|can|could|you|and|but|i|i'd|like|want) )*(?:be|make|choose|pick|take|find|more|less|something|someone|anything|give|show|do|is|are|if) /;

function courtesy(s: Sentence): Meaning | null {
  if (says(s, HELLO)) return { kind: "said", as: "hello" };
  if (says(s, THANKS)) return { kind: "said", as: "thanks" };
  if (says(s, PRAISE)) return { kind: "said", as: "praise" };
  const kind = !s.asks && !WANTS_IT.test(s.t) && (s.words.some((w) => ADMIRES.has(w) && !/^(?:like|love|look|sound|feel|seem)/.test(w)) || LIKES_HER.test(s.t));
  return kind && !s.words.some((w) => isContent(w) || REFUSES.has(w) || DEPENDS.has(w)) ? { kind: "said", as: "praise" } : null;
}

const BREAKS_OFF = / (?:the|a|an|with|without|of|to|for|my|your|and|or|but|like|than|except|not|no|i|i'm|i'd|i'll|is|as|in|on|at) $/;
/** She is asked for something with these, and "never" and "wrong" say something, too. */
const TELLS = / (?:say|tell|read|decide|always|never|mine) /;
/** Worth an answer when it says anything at all: "show me" and "I'd like the one with" are only beginnings. */
function rest(s: Sentence): Meaning {
  const beginning = s.words.every(isSmall) && !TELLS.test(s.t) && (BREAKS_OFF.test(s.t) || (s.words.length < 4 && !s.words.some((w) => REFUSES.has(w))));
  return beginning ? NOTHING : { kind: "said" };
}

/** What can be said whatever is asked. */
const anyTime = (s: Sentence, asked: Asked): Meaning | null =>
  ordered(s, asked) ?? (doubts(s, asked) ? { kind: "ask", about: "trust" } : null) ?? renamed(s, asked) ?? rewished(s, asked) ?? revisited(s, asked);

/** To an open question of hers everything is an answer, "yes" and "no" too; only what is said to her is not. */
const ownWords = (s: Sentence, asked: Asked): Meaning => {
  const m = phrase(s, asked);
  if (m?.kind === "later" || m?.kind === "skip") return m;
  const kind = courtesy(s);
  if (kind?.kind === "said" && kind.as !== "praise") return kind;
  return question(s, asked) ?? (empty(s) && !m ? NOTHING : { kind: "said" });
};

/** Messages of theirs are on the page, or pasted into the talk by mistake: nothing in a letter is meant for her. */
const LETTER_FROM = 12;
const isLetter = (s: Sentence, asked: Asked): boolean => asked.step === "twin" && !asked.choices.length && s.words.length >= LETTER_FROM;

function answered(s: Sentence, asked: Asked): Meaning {
  if (isLetter(s, asked)) return { kind: "said" };
  const early = card(s, asked) ?? pointed(s, asked) ?? amounted(s, asked) ?? anyTime(s, asked);
  if (early) return early;
  if (openQuestion(asked)) return ownWords(s, asked);
  const many = several(s, asked) ?? waited(s, asked);
  if (many) return many;
  const small = phrase(s, asked) ?? phraseInParts(s, asked);
  if (asked.step === "name") return answeredName(s, asked, small ?? courtesy(s), question);
  if (asked.step === "wish") return answeredWish(s, asked, small ?? courtesy(s), question);
  return (
    small ??
    choose(s, asked) ??
    hinted(s, asked) ??
    (leavesIt(s, asked) ? { kind: "decide" } : null) ??
    (waits(s) ? { kind: "wait" } : null) ??
    known(s, asked) ??
    courtesy(s) ??
    question(s, asked) ??
    guessed(s, asked) ??
    rest(s)
  );
}

// ---------- while she had asked nothing ----------

/** They heard enough of it. */
const ENOUGH = phrases(`
  next, next please, faster, go faster, a bit faster, hurry, hurry up, i know, i know that, i know all that, yes i know, i already know, i already know that, i get it, i got it, yes i get it, come on, move on, get on with it, skip,
  and then, then what, what's next, okay next, whatever, never mind, i'm bored, boring, this is boring, that's boring, this is boring me
`);
/** "Yeah, I know, move on": all of it says so, or is only a nod. */
function enough(s: Sentence): boolean {
  const parts = partsOf(s);
  const is = (p: Sentence) => says(p, ENOUGH) || says(p, SKIP) || says(p, SKIP_ALL);
  return is(s) || (parts.length > 1 && parts.some(is) && parts.every((p) => is(p) || says(p, YES) || says(p, NOD) || says(p, ONWARD) || empty(p)));
}
const NAMES_A_CHOICE = 3;

/**
 * She is in the middle of saying something, and nothing is open. A nod is no answer to what she asks next, so it is
 * nothing here; a few words count only when they may be a choice she is about to ask for.
 */
function aside(s: Sentence, asked: Asked): Meaning {
  if (enough(s)) return { kind: "skip" };
  const m = anyTime(s, asked) ?? several(s, asked);
  if (m) return m;
  if (says(s, BACK)) return { kind: "back" };
  if (says(s, ONWARD) || says(s, YES) || says(s, NO) || says(s, NOD) || says(s, KEEP)) return NOTHING;
  const early = courtesy(s) ?? question(s, asked);
  if (early) return early;
  if (s.words.length > NAMES_A_CHOICE) return rest(s);
  // their name, before she has asked for it
  const called = asked.settled.includes("name") ? null : nameOf(s.raw);
  if (called && s.raw.includes(called.name)) return { kind: "said" };
  return Object.entries(asked.all ?? {}).some(([step, choices]) => choicesNamed(s, { ...asked, step: step as Asked["step"], choices }).length) ? { kind: "said" } : NOTHING;
}

// ---------- the signature ----------

/** What leaves without sending anything. Everything else that would be a choice here is only a yes, and a yes signs nothing. */
const SENDS_NOTHING = new Set(["other", "later", "no"]);
function unsigned(m: Meaning): Meaning {
  if (m.kind === "keep" || m.kind === "decide") return { kind: "yes" };
  return m.kind === "pick" && !SENDS_NOTHING.has(m.id) ? { kind: "yes" } : m;
}

/** Everything from "because" on. "Since yesterday" is no reason. */
const REASON = /[\s,.;:]+(?:because|(?:'|’)?cause|since|لأن|لان)\s+(?!yesterday|then|last|when|\d).*$/isu;
const HALF = / (?:but|only|just|not|and|or|mostly|mainly) $/;
const ANSWERS: ReadonlySet<Meaning["kind"]> = new Set<Meaning["kind"]>(["pick", "yes", "no", "later", "decide", "keep", "next"]);

/** "No, because I'm in a library" is a no, and "Emma, because she's British" is Emma: a reason chooses nothing itself. */
function withoutReason(s: Sentence, asked: Asked): Meaning | null {
  const head = sentence(s.raw.replace(REASON, ""));
  if (s.asks || head.raw === s.raw || !head.words.length || HALF.test(head.t)) return null;
  const m = answered(head, asked);
  if (!ANSWERS.has(m.kind)) return null;
  return m.kind === "pick" ? { ...m, sure: Math.min(m.sure, 0.7) } : m;
}

/** What this sentence means, at this step, right now. */
export function read(text: string, asked: Asked): Meaning {
  const s = sentence(text);
  if (!s.words.length) return NOTHING;
  if (talking(asked)) return aside(s, asked);
  const whole = answered(s, asked);
  const m = (whole.kind === "said" && !whole.as && withoutReason(s, asked)) || whole;
  return asked.step === "sign" ? unsigned(m) : m;
}
