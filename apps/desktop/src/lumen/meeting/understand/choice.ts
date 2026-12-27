// Did a sentence take one of the choices? Naming one is not enough: "not Frost", "is Glass slow?", "if it's dark,
// night" name one, too. Each part of the sentence that names a choice is read by the words around the name, and what
// is not clear stays open. `first` stands wherever they may only want to know it: she shows it or tells of it, and
// nothing is decided by that (types.ts).

import type { StepId } from "../kept";
import { choicesNamed, misheard, namedBySound, type Named } from "./named";
import { says, OTHER } from "./phrases";
import { amountIn } from "./places";
import { wantsToKnow } from "./questions";
import { partsOf, type Sentence } from "./sentence";
import { ACCEPTS, ADMIRES, DEPENDS, isContent, isSmall, REFUSES, SEES, TAKES } from "./small";
import { tells, tellsOfOthers } from "./tells";
import type { Asked, Meaning } from "./types";

/** Chosen by seeing or hearing it: the bare name of one asks for it, and does not yet keep it. */
export const SHOWN: ReadonlySet<StepId> = new Set<StepId>(["voice", "form", "manner"]);
/** A question about one of these is a question: "can I use Claude?" may have the answer no. */
const ASKED_ABOUT: ReadonlySet<StepId> = new Set<StepId>(["engine", "candour", "hear", "twin"]);

type Said = "taken" | "seen" | "liked" | "named" | "refused" | "open";

interface Claim {
  ids: readonly string[];
  said: Said;
  /** The part of the sentence it stands in. */
  part: number;
  from: number;
  to: number;
}

const has = (words: readonly string[], set: ReadonlySet<string>): boolean => words.some((w) => set.has(w));

// ---------- a name that is none ----------

/** "Dark at night and light during the day" is not one of the two. */
const WITH_THE_TIME = / (?:dark|darker|black|night) (?:at|by|in|during|for|when|after) .*(?:light|bright|lighter|brighter|white|day) | (?:light|bright|lighter|brighter|white|day) (?:at|by|in|during|for|when) .*(?:dark|darker|black|night) /;
/** The times of day are everyday words, and mean the light in this company only: "the evening", "make it day, please". */
const DAYTIME = /^(?:night|evening|day|morning)s?$/;
const BEFORE_IT = new Set(
  "to with for take choose pick like love want prefer it rather than not no or and but say said mean meant think guess probably maybe perhaps definitely please use keep see me yes yeah okay then just about be is was does called from instead light".split(" "),
);
const AFTER_IT = new Set("please then mode light theme one is looks look would sounds seems for now better instead rather too it i and or but maybe probably definitely with to than not no as".split(" "));
/** "Late in the evening", "as the day goes". */
const NOT_THE = new Set("in at by of on during as all through until before after for around since".split(" "));
function isLight(s: Sentence, n: Named): boolean {
  const before = (k: number): string | undefined => (s.part[n.from - k] === s.part[n.from] ? s.words[n.from - k] : undefined);
  const the = before(1) === "the";
  const ahead = before(the ? 2 : 1);
  const after = s.part[n.to] === s.part[n.from] ? s.words[n.to] : undefined;
  if (the && NOT_THE.has(ahead ?? "")) return false;
  return (!ahead || BEFORE_IT.has(ahead) || (the && isSmall(ahead))) && (!after || AFTER_IT.has(after));
}
const IDIOM: Partial<Record<StepId, RegExp>> = {
  form: / (?:take a|hold (?:my|your)|catch (?:my|your)|deep|out of|waste of|under (?:my|your)) (?:deep )?breath |ice cream|(?:over|once in) (?:the|a) (?:blue )?moon | (?:need|wear|wearing|have|got) (?:\S+ )?glasses | a glass (?!one|face|form|look|figure|woman|lady|athena) *| pick(?:ed|ing)? up | i keep birds? | (?:my|his|their|our) (?:\S+ )?(?:birds?|stones?|stars?|sky|glass|ice|snow|smoke|statue) /,
  voice: / (?:by|my|with all my|from the|sweet|dear) heart | (?:in|speak|speaking|understand|learn|learning) (?:\S+ )?english /,
  light: / in the dark (?!(?:one|mode|theme|light|version) )/,
  hear: / (?:talk|speak) (?:about|of) /,
  engine: / key (?:question|point|issue|word|thing|role|person|is (?:on|in|at|under|not|gone|lost|somewhere)) | (?:computer|machine|laptop|mac|pc) is (?:new|old|slow|fast|broken|full|dead|loud|hot|too|so|very|quite|really|not|only|an?) | my voice /,
  // "you choose the form" leaves the rest to them
  pace: / (?:voice|voices|form|light|look|looks|colours?|tone|face|shape|twin|name) /,
};
/** "It's already on this computer" speaks of something else that is there. "The one on this computer" is one of the four. */
const IS_THERE = / (?:it's|it is|that's|that is|(?<!(?:what|whatever|that|which) )(?:is|are)|(?:have|got) \S+) (?:\S+ ){0,2}(?:(?:on|in) (?:this|my) (?:own )?(?:computer|machine|laptop|mac|pc)|(?:running|installed|open)) /;
/** "Hello, Emma", "thanks, Claude": the name is said to her. */
const TO_HER = /^ (?:(?:oh|well|ah|um|so|and|yes|okay) )*(?:(hi|hello|hey|hiya|good (?:morning|evening|afternoon)|nice to meet you|pleased to meet you)|thanks|thank you|many thanks)(?: (?:there|dear|my|and|to you|too|again|a lot|very much|so much))* $/;
/** "My screen is dark": they speak of what is around them. */
const AROUND_THEM = / (?:screen|background|page|window|room|house|flat|office|text|everything|outside|monitor|display|app|computer|laptop) (?:is|was|are|looks|gets) (?:\S+ ){0,2}$/;

export function isName(s: Sentence, step: StepId, n: Named): boolean {
  if (step === "light" && n.to - n.from === 1 && DAYTIME.test(s.words[n.from]!)) return isLight(s, n);
  if ((n.ids[0] === "local" || n.ids[0] === "here") && IS_THERE.test(s.t)) return false;
  return !IDIOM[step]?.test(s.t) && !AROUND_THEM.test(` ${s.words.slice(0, n.from).join(" ")} `);
}

// ---------- one part ----------

/** "You look like smoke", "that's a statue": they say what they see. */
const REMARK =
  /^ (?:(?:yes|yeah|well|oh|wow|so|and|but|haha|ha) )*(?:you're|you are|she's|she is|he's|it's|it is|it was|that's|that is|that was|this is|this was|these are|those are|there's|there is|there are|i'm|i am|(?:you|she|it|this|that) (?:\S+ )?(?:look|looks|sound|sounds|seem|seems|feel|feels|get|gets|got|become|becomes))(?: (?:now|all|just|like|a|an|the|kind|of|more|very|really|so|bit|little|made|getting|becoming))* $/;

/** "I'd like" wants something, "I like" only likes it. */
function takes(words: readonly string[]): boolean {
  return words.some((w, i) => TAKES.has(w) || ((w === "like" || w === "love") && /^(?:i'd|we'd|would|اود)$/.test(words[i - (words[i - 1] === "really" ? 2 : 1)] ?? "")) || (/^(?:go|going)$/.test(w) && /^(?:with|for)$/.test(words[i + 1] ?? "")));
}
/** "Look at it" sees something, "look like it" does not. */
const sees = (words: readonly string[]): boolean => words.some((w, i) => SEES.has(w) && (w !== "look" || words[i + 1] === "at" || words[i - 1] === "a"));

/** The words that say more than the small ones may stand between "take" and the name, and nowhere else. */
function saysMore(before: readonly string[], after: readonly string[], shown: boolean): boolean {
  if (after.some(isContent)) return true;
  const more = before.map((w, i) => (isContent(w) ? i : -1)).filter((i) => i >= 0);
  if (!more.length) return false;
  const frame = before.map((w) => TAKES.has(w) || SEES.has(w) || w === "with" || w === "like").lastIndexOf(true);
  if (frame >= 0) return more[0]! < frame || more.length > 2;
  return !shown || more.length > 1 || more[0] !== before.length - 1;
}

/** "I don't mind the birds" is no refusal. */
const FINE_WITH_IT = / (?:don't|do not|wouldn't|doesn't|won't|didn't) (?:\S+ )?(?:mind|bother|hurt|disturb) /;

/** How a part of the sentence speaks of the choice that stands in it at `from` to `to`. */
function saidOf(before: readonly string[], after: readonly string[], step: StepId, by: Named["by"]): Said {
  const ahead = ` ${before.join(" ")} `;
  if (FINE_WITH_IT.test(ahead) || FINE_WITH_IT.test(` ${after.join(" ")} `)) return "liked";
  if (/ (?:why|how|what) (?:not|about) (?:the |a )?$/.test(ahead)) return "named";
  if (has(before, REFUSES) || / (?:change|switch|swap|replace|lose|get rid of|(?:sick|tired) of|enough of) (?:the |this |that |your |these |those )?$/.test(ahead) || / (?:over|instead of|too|too much(?: like)?|(?:any|every)(?:thing|one) but|all but|(?:too|so) many) (?:the |an? )?$/.test(ahead)) return "refused";
  if (has(after, REFUSES)) return "refused";
  // "what if you were the statue" suggests it
  if (has(ahead.startsWith(" what if ") ? before.slice(2) : before, DEPENDS) || (step === "candour" && PARTLY.test(`${ahead}${after.join(" ")} `))) return "open";
  if (by === "word" && REMARK.test(ahead) && !(step === "light" ? /^ (?:it's|it is) the $/ : SHOWN.has(step) ? /^$/ : /^ (?:it's|it is) (?:the |a )?$/).test(ahead)) return "open";
  if (saysMore(before, after, SHOWN.has(step))) return "open";
  if (sees(before) || sees(after)) return "seen";
  if (takes(before) || takes(after)) return "taken";
  if (has(after, ACCEPTS) || has(before, ACCEPTS)) return SHOWN.has(step) ? "liked" : "taken";
  return has(before, ADMIRES) || has(after, ADMIRES) ? "liked" : "named";
}

/** "Don't argue too much", "push back a little": half of it, and there is no card for half of it. */
const PARTLY = / (?:too|so) (?:much|often|hard|long) | (?:a little|a bit|sometimes|slightly|half) /;

const both = (a: readonly string[], b: readonly string[]): string[] => a.filter((x) => b.includes(x));

/** Two words in one part can be one thing: "a man with a British accent". */
function merged(named: readonly Named[], s: Sentence): Named[] {
  const out: Named[] = [];
  for (const n of named) {
    const last = out[out.length - 1];
    const same = last && s.part[last.from] === s.part[n.from] ? both(last.ids, n.ids) : [];
    if (last && same.length) out[out.length - 1] = { ...last, ids: same, to: n.to };
    else out.push(n);
  }
  return out;
}

/** What the ears made of a "please" that faded out: "the flock police". */
const PLEASE = /^(?:pleads|pleaser|pleasers|pleases|pleasing|pleeks|police|fleece|places?)$/;
const faded = (after: readonly string[]): readonly string[] => (after.length === 1 && PLEASE.test(after[0]!) ? ["please"] : after);
/** "Glass, not class": what comes after the "not" is another word, and says nothing about this one. */
const unlike = (after: readonly string[]): readonly string[] => (after.length === 2 && after[0] === "not" && isContent(after[1]!) ? [] : after);

function claims(s: Sentence, asked: Asked, named: readonly Named[]): Claim[] {
  return named.map((n, i) => {
    const part = s.part[n.from]!;
    const first = s.part.indexOf(part);
    const end = s.part.lastIndexOf(part) + 1;
    const last = named[i - 1];
    const next = named[i + 1];
    const beside = last && s.part[last.from] === part ? last : null;
    const before = s.words.slice(beside ? beside.to : first, n.from);
    const after = unlike(faded(s.words.slice(n.to, next && s.part[next.from] === part ? next.from : end)));
    // "I prefer Glass to Stone" leaves Stone; "from Glass to Stone" leaves Glass
    const from = beside ? s.words.slice(first, beside.from).some((w) => /^(?:from|change|switch|turn|swap)$/.test(w)) : false;
    let said = saidOf(before, next && s.part[next.from] === part ? after.filter((w) => !REFUSES.has(w)) : after, asked.step, n.by);
    if (beside && !from && /^(?:to|than|over)$/.test(before.filter((w) => w !== "the").join(" "))) said = "refused";
    if (beside && from) said = "taken";
    // "the sun is too bright" speaks of the sun
    if (next && s.part[next.from] === part && /^(?:is|was|isn't|wasn't|are|were)$/.test(s.words[n.to]!)) said = "open";
    if (before.includes("from") && next && s.words.slice(n.to, next.from).includes("to")) said = "refused";
    return { ids: n.ids, said, part, from: n.from, to: n.to };
  });
}

// ---------- the whole sentence ----------

export const CORRECTS = / (?:no|nope|wait|sorry|actually|rather|i mean|i meant|make that|on second thought|better|لا|عفوا|اقصد|بل) /;
const HESITATES = / (?:not (?:yet|sure|really|now|today)|or not|maybe not|don't know|can't decide|no idea|don't like (?:it|that|this|her|him)|never mind|forget it|on second thought|or something|not that) | h+m+ $/;

const BETTER = / (?:better|best|nicer|nicest|prefer|favourite|rather) /;
/** "I can't decide between ice and stone." */
const TORN = / (?:between|torn|(?:can't|couldn't|hard to|difficult to) (?:\S+ )?(?:decide|choose)) /;

const same = (a: Claim, b: Claim): boolean => both(a.ids, b.ids).length === Math.min(a.ids.length, b.ids.length);

/** Without those that are meant for another day, as long as one is meant for now. */
function forNow(s: Sentence, all: readonly Claim[]): readonly Claim[] {
  const now = all.filter((c) => !NOT_NOW.test(` ${s.words.filter((_, i) => s.part[i] === c.part).join(" ")} `));
  return now.length ? now : all;
}

/**
 * Which one is meant when several are named. "Glass, no, Stone": the last one, when the words before it take the others
 * back. "The statue is nice, but I'll take the birds": the one that is taken. "Glass or Stone": neither.
 */
function meant(s: Sentence, all: readonly Claim[]): Claim | null {
  const last = all[all.length - 1]!;
  const before = all[all.length - 2];
  if (!before || all.every((c) => same(c, last))) return last;
  const between = ` ${s.words.slice(before.to, last.from).join(" ")} `;
  if (CORRECTS.test(between)) return last;
  if (/ (?:or|او) /.test(between)) return null;
  // "I want the birds and the stars" wants two
  if (last.said === "named" && before.said === "taken" && /^ (?:and|plus) (?:the |a |some )*$/.test(between)) return null;
  const taken = all.filter((c) => c.said === "taken");
  if (taken.length && taken.every((c) => same(c, taken[0]!))) return taken[0]!;
  // "I like the third one, but the fourth is better"
  if (BETTER.test(` ${s.words.filter((_, i) => s.part[i] === last.part).join(" ")} `)) return last;
  // "show me the glass and the stone": one after the other, and this is the first
  return all[0]!.said === "seen" && all.every((c) => c.said === "seen" || c.said === "named") ? all[0]! : null;
}

/** "Dark or light, I don't mind", "Claude or something": one is named, and it might as well be another. */
const EITHER = / (?:or|او) (?!(?:not|no|rather|better) )/;
/** "Claude? No.", "Claude, no thanks": taken back in the same breath. */
const TAKEN_BACK = /^ (?:(?:well|oh|um|hm+|but|please|sorry) )*(?:no|nope|nah|not)(?: (?:thanks|thank you|no|not|way|really|never|please|that|that's|it|one|for me|this time))* $/;
/** "Claude now, ChatGPT later." */
const NOT_NOW = / (?:later|afterwards|tomorrow|someday|(?:one|some|another) day|(?:next|another) time|next (?:week|month|year)|in the future|eventually|لاحقا|غدا) /;

/** "If it's fast, Glass", "dark when I work": nobody knows yet whether it is so. */
const CONDITION = / (?:(?<! what )if|when|whenever|unless|until|اذا|لو (?!سمحت|سمحتي)) /;

/** Of several that fit ("the British one"), the first that is not the one they are hearing now. */
function oneOf(c: Claim, asked: Asked): string | null {
  if (c.ids.length === 1) return c.ids[0]!;
  // "my mails" may be two of the accounts, and she would begin with one of them
  if (asked.suggested !== undefined && c.ids.includes(asked.suggested) && !SHOWN.has(asked.step)) return asked.suggested;
  return SHOWN.has(asked.step) ? (c.ids.find((id) => id !== asked.tried) ?? null) : null;
}

const pick = (id: string, sure: number, first: boolean): Meaning => ({ kind: "pick", id, sure, ...(first ? { first: true } : {}) });

/** Put as a question, and still an answer: "could you be the statue?", "how about dusk?", "Emma?". */
export const REQUEST = /^ (?:(?:so|and|but|okay|well|um|please|or) )*(?:can|could|will|would|can't|couldn't|won't|wouldn't|may|might|shall) (?:you|i|we) /;
const SUGGEST = /^ (?:(?:so|and|but|okay|well|um|or) )*(?:how about|what about|why not|what if)(?: we| i| you)? /;
const LOOKS_LIKE = /^ (?:(?:so|and|but|okay|well|um) )*(?:what|how) (?:does|do|would|is|are|will|did) .* (?:look|sound|like)(?: like)? $/;
const DO_YOU_HAVE = /^ (?:(?:so|and|but|okay|well|um) )*(?:do you have|have you got|is there|are there|have you) /;
const ADVICE = /^ (?:(?:so|and|but|okay|well|um) )*(?:should|would you (?:take|choose|pick|go|recommend|prefer|like|say)|do you (?:like|prefer|recommend)|which) /;

/** "Glass, please" asks for it, and the bare "glass" may only want to see it. */
const KINDLY = / (?:please|من فضلك|لو سمحت|لو سمحتي|رجاء) /;

type Asks = "no" | "answer" | "show" | "question";
/** What a sentence with a question mark, or in the shape of a question, wants of the choice it names. */
function askedFor(s: Sentence, asked: Asked, claim: Claim): Asks {
  if (!s.asks) return "no";
  // whether she may listen is never answered by a question
  if (asked.step === "ears") return "question";
  const shown = SHOWN.has(asked.step) || asked.step === "light";
  if (ADVICE.test(s.t)) return "question";
  if (LOOKS_LIKE.test(s.t) || DO_YOU_HAVE.test(s.t)) return shown ? "show" : "question";
  if (SUGGEST.test(s.t)) return asked.step === "light" ? "answer" : "show";
  if (REQUEST.test(s.t)) return shown || ASKED_ABOUT.has(asked.step) ? (asked.step === "light" && claim.said !== "seen" ? "answer" : "show") : "answer";
  const bare = !s.words.some((w, i) => (i < claim.from || i >= claim.to) && (isContent(w) || /^(?:is|are|does|do|did|has|what|how|why|who|which|where)$/.test(w)));
  if (!bare) return "question";
  if (KINDLY.test(s.t)) return "answer";
  return asked.step === "engine" ? "question" : "show";
}

/** The choice a sentence takes, shows, or refuses; null when it does none of it clearly. */
export function choose(s: Sentence, asked: Asked): Meaning | null {
  // "tell me about Claude" asks, without the shape of a question
  if (!asked.choices.length || (!s.asks && wantsToKnow(s))) return null;
  if (asked.step === "light" && !s.asks && WITH_THE_TIME.test(s.t) && asked.choices.some((c) => c.id === "sun")) return pick("sun", 0.7, false);
  const found = choicesNamed(s, asked).filter((n) => isName(s, asked.step, n));
  // "the two on the left" are two
  if (!found.length || / (?:two|three|both) (?:on|at|from|in) the /.test(s.t)) return null;
  if (found.length > 1 && TORN.test(s.t)) return null;
  const besides = ` ${s.words.filter((_, i) => !found.some((n) => i >= n.from && i < n.to)).join(" ")} `;
  const toHer = TO_HER.exec(besides);
  if (toHer) return { kind: "said", as: toHer[1] ? "hello" : "thanks" };
  // "no thanks, Claude" may refuse, and call her Claude; "Claude? No thanks" only refuses
  if (!SHOWN.has(asked.step) && / no (?:thanks|thank you) $/.test(` ${s.words.slice(0, found[0]!.from).join(" ")} `)) return null;
  // "nobody pushes back here" is no answer to how she should disagree
  if (asked.step === "candour" && partsOf(s).some(tellsOfOthers)) return null;
  const all = forNow(s, claims(s, asked, merged(found, s)));
  const open = all.filter((c) => c.said !== "refused");
  // "that's me, except the second one"
  const against = all.filter((c) => c.said === "refused" && c.ids[0] !== "right");
  if (!open.length || (strikesOut(asked) && against.length)) return refused(s, asked, against.length ? against : all);
  // the ears write no comma for a breath: "Claude no ChatGPT" may take the first back, or keep it
  if (all.some((c, i) => i > 0 && c.said === "refused" && c.part === all[i - 1]!.part && s.words.slice(all[i - 1]!.to, c.from).join(" ") === "no")) return null;
  if (open.some((c) => c.said === "open")) return null;
  // "only when it does harm" is one of the cards, and no condition
  if (CONDITION.test(besides)) return null;
  if (EITHER.test(s.t) && !all.some((c, i) => i > 0 && EITHER.test(` ${s.words.slice(all[i - 1]!.to, c.from).join(" ")} `))) return null;
  const claim = meant(s, open);
  const id = claim && oneOf(claim, asked);
  if (!claim || !id) return null;
  if (TAKEN_BACK.test(` ${s.words.slice(claim.to).join(" ")} `)) return refused(s, asked, [claim]);
  // "the first one is right" leaves it there, and a pick would strike it out
  if (strikesOut(asked) && id !== "right" && (claim.said !== "named" || AGREES.test(s.t) || (ONLY.test(s.t) && !IS_WRONG.test(s.t)))) return null;
  if (strikesOut(asked) && id !== "right" && !IS_WRONG.test(s.t) && (KINDLY.test(s.t) || / (?:in|with|use|write|make) /.test(s.t))) return null;
  // the microphone never opens on a sentence with a no in it
  if (asked.step === "ears" && id === "yes" && has(s.words, REFUSES)) return null;
  const asks = askedFor(s, asked, claim);
  if (asks === "question") return null;

  const others = s.words.filter((_, i) => s.part[i] !== claim.part && (i < claim.from || i >= claim.to));
  const around = [s.part[0]!, s.part[s.part.length - 1]!].includes(claim.part);
  if (others.some(isContent) && !around) return null;
  const later = ` ${s.words.filter((_, i) => i >= claim.to || s.part[i]! < claim.part).join(" ")} `;
  const hesitates = HESITATES.test(later);
  const taken = claim.said === "taken" || (claim.said === "named" && KINDLY.test(s.t));
  const sure = asks === "answer" || others.some(isContent) || claim.said === "liked" ? 0.7 : taken ? 1 : 0.9;
  // "a man" is two of the voices, and none of them has been chosen by it; "something deeper" and "some ice" only describe one
  const describes = DESCRIBES[asked.step]?.test(` ${s.words.slice(Math.max(0, claim.from - 1), claim.to + 1).join(" ")} `) === true;
  if (claim.said === "seen" || asks === "show" || hesitates || describes || claim.ids.length > 1) return pick(id, sure, true);
  if (SHOWN.has(asked.step)) {
    // "I like the statue", while she is the statue, is praise, and praise is not "keep it"
    if (claim.said === "liked" && asked.tried === id && !has(s.words, ACCEPTS)) return { kind: "said", as: "praise" };
    return pick(id, sure, !taken && asked.tried !== id);
  }
  if (claim.said !== "liked" && reserved(s, claim)) return null;
  // "Claude is already on this computer" says so, and takes nothing yet
  // and "I have ChatGPT" is no leave to send them what the microphone hears
  const only = claim.said === "liked" || (id === "openai" && asked.step === "hear" && partsOf(s).some(tells)) || (asked.step === "twin" && HAS_ONE.test(s.t)) || (asked.step === "engine" && id !== "there" && onlyTold(s, claim));
  return pick(id, sure, only);
}

/** What a voice or a form is like, and not which one it is. "I'll take the deep one" says which. */
const DESCRIBES: Partial<Record<StepId, RegExp>> = {
  voice: / (?:warm|warmer|warmest|bright|brighter|brightest|high|higher|deep|deeper|deepest|low|lower|lowest) (?!one )/,
  form: / some \S+ /,
};

/** "I have Claude, but it expired", "but don't read it": what comes after the "but" speaks against it. */
function reserved(s: Sentence, claim: Claim): boolean {
  const but = s.words.findIndex((w, i) => i >= claim.to && /^(?:but|although|though|except|لكن|ولكن)$/.test(w));
  return but >= 0 && s.words.slice(but).some((w) => isContent(w) || REFUSES.has(w));
}
/** "I use Outlook at work": it is theirs, and whether she may read it is another matter. */
const HAS_ONE = / (?:i|i've|we|we've) (?:\S+ )?(?:use|have|got|had) /;

const ALREADY = "already|also|usually|normally|mostly|always|often|currently|every|day|daily|all|the|time|a|lot|at|for|my|work|job|school|home|plan|plus|pro|subscription|account|anyway|now|too";
const USES = new RegExp(`^ (?:(?:well|so|and|yes) )*(?:i|i'm|we|we're)(?: (?:do|am|are|${ALREADY}))* (?:use|using|pay for|paying for|work with|working with|subscribed to)(?: (?:the|my|a))? $`);
const USUALLY = new RegExp(`^ (?:(?:${ALREADY}) )*$`);
const STAYS =
  / (?:nothing|not|doesn't|don't|never|without) (?:\S+ ){0,4}?(?:leave|leaves|leaving|send|sends|sending|go out|goes out) | (?:everything|all|data|it) (?:\S+ ){0,3}?(?:stay|stays|remain|remains) (?:on|in|with|here) | (?:whichever|whatever|something|one that)(?: is|'s)? (?:\S+ )?private /;

/** "Claude is already on this computer", "we use Claude at work", "my data should stay on my computer": it is so, and that may be why they will take it. */
function onlyTold(s: Sentence, claim: Claim): boolean {
  const said = (keep: (i: number) => boolean): string => ` ${s.words.filter((_, i) => s.part[i] === claim.part && keep(i)).join(" ")} `.replace("  ", " ");
  const after = said((i) => i >= claim.to);
  return IS_THERE.test(s.t) || STAYS.test(said(() => true)) || (after !== " " && USUALLY.test(after) && USES.test(said((i) => i < claim.from)));
}

/** Said about the engine, and not yet choosing it: "I use ChatGPT every day", "nothing should leave this computer". She speaks of the one that fits, and asks. */
export function hinted(s: Sentence, asked: Asked): Meaning | null {
  // all four of them stand on the page
  if (asked.step !== "engine" || s.asks || !["key", "local"].every((id) => asked.choices.some((c) => c.id === id))) return null;
  if (STAYS.test(s.t) && !choicesNamed(s, asked).some((n) => n.ids[0] !== "local")) return pick("local", 0.7, true);
  const named = choicesNamed(s, asked);
  const one = named.length === 1 ? named[0]! : null;
  if (!one || !USES.test(` ${s.words.slice(0, one.from).join(" ")} `.replace("  ", " ")) || !USUALLY.test(` ${s.words.slice(one.to).join(" ")} `.replace("  ", " "))) return null;
  return pick(one.ids[0]!, 0.7, true);
}

/** What she found out about them can be struck out, one by one: "the second one is wrong". */
const strikesOut = (asked: Asked): boolean => asked.choices.some((c) => c.id === "right");
/** "Only the first one" may be the one that stays, or the one that goes. */
const ONLY = / (?:only|just) /;
const IS_WRONG = / (?:wrong|false|incorrect|untrue|delete|remove|out) /;
const AGREES = / (?:right|true|correct|me|keep|stay|stays|fits|yes|yeah|yep|good|fine|okay|like|love|صحيح|نعم) /;

/** "Not the birds", while she is the birds, asks for somebody else. */
function refused(s: Sentence, asked: Asked, all: readonly Claim[]): Meaning | null {
  if (s.asks) return null;
  const ids = all.flatMap((c) => c.ids);
  if (strikesOut(asked)) return ids.length === 1 && ids[0] !== "right" ? pick(ids[0]!, 0.9, false) : null;
  if (asked.tried !== undefined && ids.includes(asked.tried)) return { kind: "next" };
  if (says(s, OTHER) || (asked.tried !== undefined && / too \S+ $/.test(s.t))) return { kind: "next" };
  // where "no" has a card of its own, "I don't have Gmail" is not that one
  if (asked.tried !== undefined || asked.choices.some((c) => c.id === "no")) return null;
  return asked.suggested !== undefined && ids.every((id) => id === asked.suggested) ? { kind: "no" } : null;
}

// ---------- an amount ----------

const AMOUNT = /^\$?\d+/;
/** Every card is an amount. */
export const areAmounts = (asked: Asked): boolean => asked.choices.length > 0 && asked.choices.every((c) => AMOUNT.test(c.words[0] ?? ""));
/** Round it, or cap it, and it is still the same amount. "In ten minutes" and "five questions" are none. */
const ABOUT_SO_MUCH = new Set("max maximum minimum most limit up more than under below about around roughly exactly per each every hundred dollar dollars euro euros buck bucks pound pounds usd eur month monthly دولار شهريا".split(" "));
const LEAST = / (?:the (?:lowest|smallest|least|cheapest|minimum)|as (?:little|low|cheap) as possible) /;
const MOST = / the (?:highest|biggest|largest|most|maximum) /;

/** Where every card is an amount, any other amount is an answer, too: "make it thirty five". The id is the number. */
export function amounted(s: Sentence, asked: Asked): Meaning | null {
  if (s.asks || !areAmounts(asked)) return null;
  const all = asked.choices.map((c) => Number(c.id)).sort((a, b) => a - b);
  const edge = LEAST.test(s.t) ? all[0] : MOST.test(s.t) ? all.at(-1) : undefined;
  // "ten, no, twenty"
  const amount = edge ?? amountIn(s.words) ?? (CORRECTS.test(s.t) ? amountIn(partsOf(s).at(-1)!.words) : null);
  const beside = s.t.replace(LEAST, " ").replace(MOST, " ").trim().split(" ").filter((w) => w && !isSmall(w) && !ACCEPTS.has(w) && !ABOUT_SO_MUCH.has(w) && amountIn([w]) === null);
  if (amount === null || beside.length || / (?:too|if|when|first|last|next) | not (?:the |\$?\d|twenty |ten |five |fifty )/.test(s.t)) return null;
  // "I'll take two": two dollars, or the second card?
  if (amount <= asked.choices.length && amount < all[0]! && !/ (?:dollars?|euros?|bucks?|pounds?|usd|eur|month) |\$/.test(s.t)) return { kind: "said" };
  return pick(String(amount), takes(s.words) ? 1 : 0.9, false);
}

/** What was written down is another word that sounds like one of them, or nearly. A guess is only shown, or spoken of. */
const guess = (near: Named | null): Meaning | null => near && pick(near.ids[0]!, 0.5, true);
export const known = (s: Sentence, asked: Asked): Meaning | null => guess(misheard(s, asked));
export function guessed(s: Sentence, asked: Asked): Meaning | null {
  const refuses = s.words.some((w) => REFUSES.has(w) && w !== "no") || / no \S+ $/.test(s.t);
  return s.asks || refuses || choicesNamed(s, asked).length ? null : guess(namedBySound(s, asked));
}
