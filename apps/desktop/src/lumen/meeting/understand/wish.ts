// What the person wants off their mind, in their own words. It is kept as they said it; here it also becomes a few
// words for a label and for "about ..." ("Selling my house"), and the picture the lines rise into.

import type { PictureOf } from "../types";
import { cap } from "./sentence";

/** A label has room for this much. */
const LABEL = 44;

// ---------- away with everything that only leads up to it ----------

/** Said before it begins. */
const OPENING =
  /^(?:(?:um+|uh+|[uea]hm+|er+m?|hm+|well|so|okay|ok|oh|yes|yeah|and|but|hi|hello|hey|athena|please|maybe|perhaps|actually|honestly|basically|you know|i think|i guess|i mean|let me (?:see|think)|to be honest|the thing is|the problem is|my problem is|here's the thing|right now|at the moment|first of all|first|just|then)[\s,.:!…–-]+)+(?=\S)/i;

const ADVERBS = "(?:(?:finally|really|quickly|just|maybe|also|actually|somehow|properly|slowly|eventually|definitely|still|please|urgently|probably|simply|kindly) )*";
const WHO = "(?:i|we|you|she|he|they|someone|somebody|one)";
/** They want something, or want help with it. What follows is what they want to do: "I'd like to", "can you help me". */
const TO_DO = new RegExp(
  "^(?:" +
    [
      `${WHO}(?:'d| would| do)? ${ADVERBS}(?:like|love|want|need|have|hope|hate|wish|got|ought|try|plan)(?: (?:you|her|somebody|someone|help))? to`,
      `${WHO}(?:'m|'re| am| are|'ve been|'s| is|'ve| have) ${ADVERBS}(?:trying|planning|going|hoping|looking|thinking|meaning|supposed|about|struggling|got|wanting|needing) (?:to|about|on|of|at)`,
      `${WHO} (?:must|should|have got to|gotta|will|may|might|could|can)(?! (?:be able to|not))`,
      `${WHO} (?:keep forgetting|never manage|don't manage|can't seem|don't know how|have no idea how|don't know where|wonder how|was hoping|were hoping|was wondering how|always forget) to`,
      "(?:can|could|will|would) (?:you|we|i)(?: please)?(?: help (?:me|us))?(?: to| (?=\\S))?",
      "(?:please )?help (?:me|us)(?: to)?",
      "how (?:do|can|could|should|would|to)(?: (?:i|we|you))?(?: best)?",
      "what(?:'s| is) the (?:best|easiest|fastest|cheapest|right) way to|what's the best way to|is there (?:a|any) (?:good |easy )?way to|is it possible to",
      "(?:my|our) (?:wish|dream|plan|goal|idea|problem) is to|it would be (?:nice|great|good) to|it's time to|remind (?:me|us) to|let's|let us|to",
      "should (?:i|we)",
    ].join("|") +
    `) ${ADVERBS}(?=\\S)`,
  "i",
);
/** What follows is the thing itself: "I need help with my taxes", "it's about my garden". */
const WITH = new RegExp(
  "^(?:" +
    [
      `${WHO}(?:'d| would)? ${ADVERBS}(?:like|love|need|want|have|could use)(?: (?:some|a bit of|a little|your|a))? (?:help|hand|assistance|support|advice|problem|problems|trouble|a hand) (?:with|on|about|for|in)`,
      "(?:can|could|will|would) (?:you|we) (?:please )?(?:help|assist|support) (?:me|us) (?:with|on|in|out with)",
      "(?:please )?help (?:me|us) (?:with|on|out with)|help with|(?:some )?(?:help|advice) (?:with|on|about)",
      "(?:it's|it is|this is|that's|that is|it would be|that would be) (?:all )?about|(?:it's|it is)(?= (?:my|our) )|(?:my|our) (?:wish|dream|goal|idea|problem|biggest problem|biggest worry) is|what(?:'s| is) on my mind is|i(?:'m| am) (?:(?:worried|stressed|thinking|worrying) about|(?:tired|sick|fed up|done) (?:of|with))",
      `${WHO}(?:'d| would)? ${ADVERBS}(?:like|love|need|want)|${WHO}(?:'ve| have) (?:got )?(?=(?:a|an|two|three|my|to do) )|give me|find me(?= )|get me`,
    ].join("|") +
    `) (?=\\S)`,
  "i",
);
/** "I'm moving to Berlin", "we're getting married": it already is in the form a label wants. */
const DOING = /^(?:i'm|i am|we're|we are|i've been|we've been|i have been|i keep) (?:(?:currently|just|still|also|now|finally|slowly) )*(?=\p{L}+ing\b)/iu;

const ARABIC_LEAD = /^(?:مرحبا|حسنا|من فضلك|لو سمحت|لو سمحتي)?[\s،,]*(?:[أا]ريد [أا]ن|[أا]ود [أا]ن|[أا]حتاج [إا]لى|[أا]حتاج|[أا]ريد|[أا]ود|ساعديني في|ساعديني على|هل يمكنك [أا]ن|هل يمكنك مساعدتي في|يجب [أا]ن|علي [أا]ن)\s+/u;

// ---------- "sell my house" is "selling my house" ----------

/** The last letter is written twice: "planning", "getting". */
const DOUBLED = new Set("get set sit put cut run swim stop plan win begin let shop quit hit dig fit skip drop trim wrap ship chat jog rid split transfer refer log unplug prep map scan cancel travel control model label".split(" "));
/** A wish that begins with one of these is put like an order: "clean the garage". */
const VERBS = new Set(
  (
    "sell buy find book plan write learn move clean renovate finish get make build fix paint organise organize prepare start stop lose save apply look do pay quit read sort repair change choose visit call cook teach train rent cancel compare collect " +
    "declutter hire launch open order register replace send translate update become win go travel meet invite cut grow plant sew knit decorate design create draw play practise practice study pass improve understand tidy wash walk feed take bring pick drive " +
    "fly marry divorce reduce automate migrate upgrade install set put hang publish edit record film host attend join leave settle file submit deal handle manage track research check review answer keep remember surprise celebrate throw help kill import export invest arrange fill empty swap donate"
  ).split(" "),
);
const NOT_A_VERB = /^(?:the|a|an|my|our|your|his|her|their|this|that|these|those|some|more|less|no|not|i|we|you|it|with|about|for|in|on|at|better|two|three)$/i;

function doing(verb: string): string {
  const w = verb.toLowerCase();
  if (/ie$/.test(w)) return `${w.slice(0, -2)}ying`;
  if (w.length > 2 && /e$/.test(w) && !/(?:ee|oe|ye)$/.test(w)) return `${w.slice(0, -1)}ing`;
  return DOUBLED.has(w) ? `${w}${w.at(-1)}ing` : `${w}ing`;
}

const EVENTS =
  /\b(?:wedding|party|birthday|trip|holidays?|vacation|honeymoon|journey|tour|weekend|week|weeks|days|conference|event|meeting|dinner|lunch|brunch|picnic|funeral|anniversary|christmas|reunion|concert|festival|workshop|visit|move|year|summer|winter|spring|autumn|baptism|graduation|ceremony|barbecue|menu|garden|speech|presentation)\b/i;
/** Planning a thing is the thing: "plan a party" is about the party. For other things the work is what matters. */
const PLANNING = /^(?:plan|planning|prepare|preparing|organi[sz]e|organi[sz]ing|arrange|arranging|set up|setting up|get ready|getting ready)(?: for)? (?=\S)/i;

function named(s: string, verb: boolean): string {
  const thing = s.replace(PLANNING, "");
  if (thing !== s && !/^(?:to|on|out|how|what|where|when) /i.test(thing) && (EVENTS.test(thing) || /^plan/i.test(s))) return thing;
  const [first = "", ...rest] = s.split(" ");
  if (!verb || !/^\p{Script=Latin}{2,}$/u.test(first) || NOT_A_VERB.test(first) || /ing$/i.test(first)) return s;
  return [doing(first), ...rest].join(" ");
}

// ---------- so that it fits ----------

/** With what comes after these it is said more exactly, and without it, it is still said. */
const GOES_ON = /[,;:.!?،؟…](?=\s|$)|\s[-–—]\s|\s(?:and (?:then|i|we|my|it|so|also)|but|because|so that|which|before|until|since|although|while|if|when|after|without|و(?:لكن|لان))\s/iu;
const DANGLING = /(?:\s+(?:the|a|an|for|to|and|in|of|with|my|our|on|at|by|from|that|who|or|but|which|is|are|we|i|her|his|their|your|so|because|before|after|until|as|into|about|some|this|very|little|small|old|new|two|three|في|من|على|الى|و))+$/i;

const BREAKS_OFF = /(?:\s+(?:the|a|an|and|or|but|my|our|your|his|her|their|و))+$/i;

function fitted(s: string): string {
  let out = s;
  const sentence = /[.!?؟;](?=\s|$)/.exec(out);
  if (sentence && sentence.index > 7) out = out.slice(0, sentence.index);
  // the last break that leaves something short enough, and still enough of it
  while (out.length > LABEL) {
    const breaks = [...out.matchAll(new RegExp(GOES_ON.source, "giu"))].map((m) => m.index).filter((at) => at > 9);
    const at = breaks.at(-1);
    if (at === undefined) break;
    out = out.slice(0, at);
  }
  if (out.length > LABEL) out = out.slice(0, LABEL + 1).replace(/\s?\S*$/, "") || out.slice(0, LABEL);
  out = out.replace(/[\s,;:.!?،؟…–-]+$/, "");
  // "what the noise in my car is" ends well, as long as nothing was cut off
  return out.replace(out === s ? BREAKS_OFF : DANGLING, "");
}

/** What a label is made from stands at the beginning. */
const READ_MOST = 400;

/** The wish in a few words, for a label and for "about ..." in a sentence. */
export function shorten(wish: string): string {
  const whole = wish.slice(0, READ_MOST).replace(/[’`´]/g, "'").replace(/\s+/g, " ").trim().replace(/^["'“”„]+|["'“”]+$/g, "").replace(/[\s.!?؟,;:…-]+$/, "");
  let s = whole;
  let verb = false;
  for (let round = 0; round < 6; round++) {
    const before = s;
    s = s.replace(OPENING, "").replace(ARABIC_LEAD, "");
    const next = [WITH, TO_DO, DOING].map((lead) => ({ lead, rest: s.replace(lead, "") })).find((x) => x.rest !== s && x.rest);
    if (next) {
      s = next.rest;
      verb = next.lead === TO_DO;
    }
    if (s === before) break;
  }
  // "do not forget her birthday" stays as it is
  const told = (verb || VERBS.has(s.split(" ")[0]!.toLowerCase())) && !/^do not /i.test(s);
  const short = named(s, told).replace(/^(?:the|a|an|some) (?=\S+\s\S)/i, "");
  return cap(fitted(short)) || cap(fitted(whole)) || cap(whole.slice(0, LABEL));
}

// ---------- the picture ----------

const TRAVEL =
  /\b(?:trips?|travel|travell?ing|nights?|weeks?|days?|months?|visit|visiting|go|going|plan|planning|holidays?|vacation|flights?|fly|flying|see|tour|honeymoon|journey|itinerary|route|hotels?|backpacking|spring|summer|autumn|winter|blossoms?|january|february|april|june|july|august|september|october|november|december|(?:in|next|this) (?:march|may))\b|رحل[هة]|السفر|سفر|زيار[هة]|اسبوع|أسبوع/i;
const JAPAN = /\b(?:japan|tokyo|kyoto|osaka)\b|اليابان|طوكيو/i;

const WEDDING = /\bweddings?\b|\b(?:get(?:s|ting)?|got) married\b|\bmarr(?:y|ies|ying)\b|زفاف|عرس/i;
/** A wedding that is only a date ("ten kilos less before the wedding"), one that is not to be, or one that is somebody's work. */
const NO_WEDDING = new RegExp(
  [
    "\\b(?:before|until|till|by|since) (?:[\\p{L}']+ ){0,3}(?:wedding|married)",
    "\\b(?:not|don't|never|won't|should|whether|cancel|cancelled|call(?:ed)? off|without) (?:[\\p{L}']+ ){0,4}(?:wedding|married|marry)",
    "\\bdivorced?\\b|\\bex\\b|\\bi'?a?m an? (?:[\\p{L}']+ )?wedding|\\bwedding (?:[\\p{L}']+ )?(?:business|company|shop|studio|industry|agency)",
  ].join("|"),
  "iu",
);

const HOME = "(?:flat|apartment|house|condo|home|cottage|villa|townhouse|bungalow)(?![-'\\p{L}])(?! (?:plants?|insurance|keys?|made|office|cinema|phone))";
const WHOSE = "(?:(?:my|our|his|her|their|the|a|an|this|old|own|first|second|small|little|big|empty|family|summer|holiday|[\\p{L}]+'s?) ){0,4}";
const FLAT = new RegExp(
  `(?<!\\p{L})(?:(?:sell(?:ing)?|sale of|buyers? for) ${WHOSE}${HOME}|${HOME} (?:is |are )?(?:up )?(?:for sale|on the market)|put(?:ting)? ${WHOSE}${HOME} (?:up for sale|on the market))|بيع (?:ال)?(?:شق[هةت]|منزل|بيت)`,
  "iu",
);

function pictured(s: string): PictureOf {
  if (JAPAN.test(s) && TRAVEL.test(s)) return "japan";
  if (WEDDING.test(s) && !NO_WEDDING.test(s)) return "wedding";
  return FLAT.test(s) ? "flat" : "own";
}

/**
 * What the lines rise into when she thinks about it. It only has to fit: whose wedding it is does not matter. What the
 * label says comes first ("sell the flat, and then we can talk about the wedding").
 */
export function pictureOf(wish: string): PictureOf {
  const label = pictured(shorten(wish));
  return label === "own" ? pictured(wish.slice(0, READ_MOST).replace(/[’`´]/g, "'")) : label;
}

// ---------- is it one ----------

/** Something is wanted: "I'd like to", "help me", "can you plan". A question in this form is a wish, and no question. */
export const WANTS = /(?:^| )(?:help (?:me|us) \S|(?:can|could|will|would) (?:you|we|i) (?:please )?(?:help|find|plan|make|write|book|organi[sz]e|get|sell|buy|move|go|arrange|sort|fix|clean|build|learn|prepare|look for|take care|remind|renovate|finish|start|teach|cook|visit|paint|apply|look after|search|research|compare|translate|check|call|order|cancel|manage|set up|create|design|develop|draft|travel|fly)|i(?:'d| would) (?:like|love) to|i (?:want|need|have|must|should)|we (?:want|need|have|must|should))(?: |$)/;

/** They speak of her, or of this moment, and not of what is on their mind. */
export const REMARK =
  / (?:all |all of )?(?:these|your|so many|too many) questions |^ (?:(?:oh|well|haha|ha|wow|hm|um|and|but|so) )*(?:you(?:'re| are| look| sound| seem| have| talk| speak| don't| can't| know (?:everything|nothing|me|it|that|too|what|how|who|why))|your (?:voice|face|eyes|look|name)|i (?:like|love|hate|don't like) (?:you|your|this|that|it)|(?:that|this|it)(?:'s| is| was| looks| sounds) (?:\S+ ){0,2}?(?:nice|cool|funny|great|beautiful|lovely|weird|strange|creepy|scary|interesting|amazing|impressive|good|boring|annoying|stupid|silly|crazy|cute|fun|bad|awful|slow)|what an? |how (?:nice|lovely|cute|funny|sweet)|i'm (?:tired|bored|hungry|fine|good|okay|well|here|ready|back|busy|excited|curious)(?= (?:now|today|too|and you|thanks|of this|of you|$)))/;
