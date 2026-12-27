// A person's name out of what they said, in any script (ADR 0110). "My name is ..." may be followed by nearly
// anything; "I'm ..." is mostly followed by something else ("I'm tired"), and a word that stands alone is a name only
// where one was asked for. What comes out always fits the setting: letters, marks, spaces, hyphens, apostrophes and
// full stops, at most PERSON_NAME_MAX characters.

import { PERSON_NAME_MAX } from "../../../lib/contract";
import { isContent } from "./small";

export interface Called {
  name: string;
  /** Said letter by letter, or with a letter named: it is written exactly so. */
  spelled: boolean;
}

/** What people say before they come to it. */
const LEAD =
  /^(?:(?:hi|hello|hey|well|u+m+|u+h+|h+m+|[ueaä]+h+m+|e+r+m*|oh|ok|okay|so|yes|yeah|yep|no|nope|nah|sorry|actually|sure|right|wait|almost|not quite|not really|wrong|good (?:morning|afternoon|evening|day)|there|athena|excuse me|مرحبا|[أا]هلا|السلام عليكم|لا|نعم|بل)[\s,.!…–-]+)+(?=\S)/iu;

const SAYS_SO = [
  "my (?:first |full |real )?name(?:'s| is| would be)?|(?:change|set|correct) my name to|the name(?:'s| is)|name(?:'s| is)|i'm called|i am called|i go by|i'm known as|(?:it's|it is) spelled|spelled",
  "(?:you (?:can|may|could|should) |please |just |people |they |everyone |everybody |(?:all )?(?:my )?friends |all )*(?:always )?calls? me",
  "[أا]?سمي(?: هو)?|الاسم(?: هو)?|[أا]دعى|ناد[يو]?ني(?: ب)?|[أا]دع[يو]?ني(?: ب)?|يمكنك مناداتي(?: ب)?",
  // people fall back into their own language for this one
  "jmenuj[iu] se|říkej(?:te)? mi|volám sa|ich hei(?:ß|ss)e|mein name ist|je m'appelle|me llamo|mi nombre es|mi chiamo|me chamo|meu nome é|nazywam się|mam na imię|меня зовут|мене звати|jag heter|jeg heter|jeg hedder|ik heet",
].join("|");
const MAY_SAY_SO = "i'm|i am|im|it's|it is|its|this is|that's|that is|just|já jsem|ich bin|je suis|soy|sono|[أا]نا|я";
const STRONG = new RegExp(`(?<=^|[\\s,.!?;،])(?:${SAYS_SO})[\\s:,]+(?=\\S)`, "giu");
const WEAK = new RegExp(`(?<=^|[,.!?;،]\\s*)(?:${MAY_SAY_SO})\\s+(?=\\S)`, "giu");

/** What follows a name is no part of it. */
const ENDS =
  /[,;:!?()\n،؛؟…]|(?<!(?:^|[\s.])(?:\p{L}|mr|mrs|ms|dr|st|prof))\.(?=\s|$)|\s(?:(?:it's |it is )?(?:nice|pleased|glad|happy|good|great|lovely) (?:to|meeting)|and (?:you|i|i'm|this|my|what|that(?:'s)?)|but|by the way|thanks|thank you|please|how are|from|here|not|or|is (?:my|fine|good|enough|okay|ok|what)|will do|for short|with (?:a|an|the|one|two|double)|without|as in|like|because|though|too|as well|now|if|when|و[أا]نت|من|لو|رجاء|شكر\S*|فقط|بس|وليس)(?=\s|$|[.,!?])/iu;

const NO_NAME = new Set(
  (
    "a an the not no yes ok okay nothing none nobody noone somebody someone anyone anonymous secret private personal irrelevant unknown hidden what who why how where which later enough me you him her us them it that this there done true about for " +
    "busy sure ready tired happy hungry sad afraid confused curious excited bored late early new old young married single retired sick glad pleased interested worried nervous scared impressed crazy stupid silly funny kidding joking serious lost stuck " +
    "home work weather man woman boy girl mother father mum mom dad wife husband doctor teacher student developer engineer designer writer artist user guest human person customer friend boss captain sir madam " +
    "annoyed amused surprised relieved relaxed stressed exhausted disappointed overwhelmed convinced satisfied delighted thrilled bothered finished offended offline online outside inside upset awake asleep alone free open blind deaf pregnant sleepy lazy shy polite rude honest patient impatient reluctant hesitant confident independent " +
    "complicated difficult hard easy long short important possible different normal simple wrong right whatever something everything anything always never maybe perhaps still only very too also " +
    "czech slovak german english american british french spanish italian polish russian ukrainian arab chinese japanese indian dutch european " +
    "talk speak sound sing act say tell read write turn run play let listen look call ask answer move open close sign send type begin continue explain describe imagine remember forget leave " +
    "tomorrow today tonight yesterday monday tuesday wednesday thursday friday saturday sunday asap anytime again wait stop back skip next cancel help sorry thanks thank please hello hi hey goodbye bye maybe " +
    "لا نعم لاحقا شيء احد هنا هذا هذه ذلك هو هي انا ليس ليست لست غير لن لم قد كل سر خاص افضل اريد احب تقريبا تماما بالضبط اسمي الاسم مجهول تناديني تدعوني متعب متعبه بخير مشغول مشغوله مهم مهما اقول اعرف"
  ).split(" "),
);
/** Small words that are names, too. Ali is written like the Arabic for "on". */
const NAMES_TOO = new Set("will may bill claude page athena علي".split(" "));
const TITLES = new Set("mister mr mrs ms miss misses doctor dr professor prof sir".split(" "));
/** "I'm sceptical", "I'm cautious". Names end in many ways, and never in these. */
const ADJECTIVE = /.{2}(?:ous|ful|less|able|ible|ical|istic|atic)$/;
const PARTICLES = new Set("de the da di do dos del della van von der den ten la le el al bin ibn ben abu y e".split(" "));

const LETTER = "[\\p{L}\\p{M}]";
const UNFIT = /[^\p{L}\p{M}\s'’.\-\u2010\u2011\u200c\u200d]/gu;

const low = (w: string): string => w.toLowerCase().replace(/[’]/g, "'").replace(/[.]+$/, "").replace(/[أإآ]/g, "ا").replace(/(\p{L})\1{2,}/gu, "$1");
/** Arabic has no large letters, so there they say nothing. */
const hasCase = (w: string): boolean => w.toLowerCase() !== w.toUpperCase();
export const isLower = (w: string): boolean => hasCase(w) && w === w.toLowerCase();
const ordinary = (w: string): boolean => NO_NAME.has(low(w)) || (!isContent(low(w)) && !NAMES_TOO.has(low(w)));

/** The first letter of each word large, and what was shouted made quiet: "RADEK" is Radek, "JT" stays. */
function written(words: readonly string[]): string {
  const all = words.every(isLower);
  return words
    .map((w, i) => {
      if (/^\p{Lu}{3,}$/u.test(w) && /[AEIOUY]/.test(w.normalize("NFD"))) w = w[0]! + w.slice(1).toLowerCase();
      if (!all || (i > 0 && PARTICLES.has(w))) return w;
      return w.replace(/(^|-)(\p{L})/gu, (_, before: string, c: string) => before + c.toUpperCase());
    })
    .join(" ");
}

/** The words that may be a name, as they stand after "my name is" or alone. */
function candidate(text: string): string[] {
  const end = ENDS.exec(text);
  const said = (end ? text.slice(0, end.index) : text).replace(UNFIT, "").trim();
  return said
    .split(/\s+/)
    .map((w) => w.replace(/^[-'’.]+|[-'’]+$/g, "").replace(/^(\p{L}{4,})\.+$/u, "$1"))
    .filter((w) => /\p{L}/u.test(w));
}

const large = (w: string): boolean => !isLower(w) || PARTICLES.has(w) || TITLES.has(low(w));

/** `how`: what stood before it. "I'm" is followed by a name only when the word is no other word. */
function fits(words: readonly string[], how: "strong" | "weak" | "bare"): boolean {
  const [first] = words;
  if (!first || words.length > 5) return false;
  // "An" and "The" are names in Vietnam; "The Boss" and "Not Sure" are none
  if (words.length > 1 && words.every((w) => hasCase(w) && large(w)) && (!NO_NAME.has(low(first)) || TITLES.has(low(first)) || first === "An")) return !isLower(words.at(-1)!);
  if (NO_NAME.has(low(first))) return false;
  if (how !== "strong" && isLower(first) && ADJECTIVE.test(first)) return false;
  if (how === "strong") return words.length < 4 && !words.some(ordinary);
  if (how === "weak" && isLower(first) && /ing$/.test(first) && first.length > 5) return false;
  if (words.length > 3 || words.some(ordinary)) return false;
  // "nice weather" and "red car" are two small words; a name of several has been written large, or is one of these
  return words.length === 1 || how === "weak" || words.every((w) => isLower(w) || !hasCase(w));
}

// ---------- letter by letter ----------

const LETTERS = new RegExp(`(?<=^|[\\s,.:;!?(])((?:${LETTER}[\\s.,\\-–]+){2,}${LETTER})(?=$|[\\s.,!?)])`, "u");
const DOUBLE = /\bdouble (\p{L})\b/giu;

function spelledOut(text: string): string | null {
  const m = LETTERS.exec(text.replace(DOUBLE, "$1 $1"));
  if (!m || /^\s+\p{Lu}\p{Ll}/u.test(text.slice(m.index + m[0].length))) return null;
  const name = m[1]!.replace(/[^\p{L}\p{M}]/gu, "").toLowerCase();
  return name[0]!.toUpperCase() + name.slice(1);
}

/** What a letter may have been heard as. */
const HEARD_AS: Record<string, RegExp> = { k: /ck|c|q|g/i, c: /k|s/i, y: /ie|i/i, i: /y/i, z: /s/i, s: /z|c/i, f: /ph/i, v: /w/i, w: /v/i, j: /y|g/i };
const NAMED_LETTER = /\b(with|without)\s+(?:a|an|the|no|one)\s+([a-z])\b/i;

/** "Marec with a k", "Sarah without the h". */
function respelled(name: string, text: string): Called | null {
  const m = NAMED_LETTER.exec(text);
  if (!m) return null;
  const letter = m[2]!.toLowerCase();
  const at = name.toLowerCase().lastIndexOf(letter);
  const large = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  if (m[1]!.toLowerCase() === "without") return { name: at < 1 ? name : name.slice(0, at) + name.slice(at + 1), spelled: true };
  if (at >= 0) return { name, spelled: true };
  const swapped = HEARD_AS[letter] ? name.replace(HEARD_AS[letter], letter) : name;
  const longer = letter === "h" && !/[aeiouy]$/i.test(name) ? `${name.slice(0, -1)}h${name.slice(-1)}` : `${name}${letter}`;
  return { name: large(swapped === name ? longer : swapped), spelled: true };
}

// ---------- the whole answer ----------

/** Not longer than a name may be, and never cut inside a word. */
function short(name: string): string {
  if ([...name].length <= PERSON_NAME_MAX) return name;
  return [...name].slice(0, PERSON_NAME_MAX + 1).join("").replace(/\s?\S*$/u, "") || [...name].slice(0, PERSON_NAME_MAX).join("");
}

const tidy = (text: string): string => text.normalize("NFC").replace(/[‘’`´ʼ]/g, "'").replace(/["“”„«»]/g, "").replace(/\s+/g, " ").trim().slice(0, 300);

/** "Don't call me Bob", "nobody calls me Robert". */
const NOT_SO = /(?:n't|n’t|\bnot|\bnever|\bnobody|\bno one|\bstop|لا)\s+(?:(?:please|just|ever|to|you)\s+)*$/iu;
/** What stands after each of these openings, the last one first: "my name isn't Radek, it's Radim". */
const after = (text: string, frame: RegExp): string[] =>
  [...text.matchAll(frame)].filter((m) => !NOT_SO.test(text.slice(0, m.index))).map((m) => text.slice(m.index + m[0].length)).reverse();

function called(words: readonly string[], text: string): Called {
  const name = short(written(words));
  return respelled(name, text) ?? { name, spelled: false };
}

/** "Christopher, but Chris is fine." */
const SHORT_FORM = /(?:^|[,.;]\s*|\s)(\p{Lu}[\p{L}\p{M}'-]+) (?:(?:is|would be|will be) (?:fine|enough|okay|ok|good|easier|shorter)|will do|for short)(?=$|[\s.,!])/u;

/** A name they give of their own accord: "my name is Radim", "call me JT". */
export function nameGiven(raw: string): Called | null {
  const text = tidy(raw);
  const words = after(text, STRONG).map(candidate).find((w) => fits(w, "strong"));
  const letters = words || STRONG.test(text) ? spelledOut(text) : null;
  STRONG.lastIndex = 0;
  if (letters) return { name: short(letters), spelled: true };
  return words ? called(words, text) : null;
}

/** The name in an answer to "What should I call you?", or null when there is none. */
export function nameOf(raw: string): Called | null {
  const text = tidy(raw);
  const letters = spelledOut(text);
  if (letters) return { name: short(letters), spelled: true };
  const given = nameGiven(text);
  if (given) return given;
  const brief = SHORT_FORM.exec(text)?.[1];
  if (brief && fits([brief], "bare")) return { name: brief, spelled: false };
  const rest = text.replace(LEAD, "");
  const weak = after(rest, WEAK).map(candidate).find((w) => fits(w, "weak"));
  if (weak) return called(weak, text);
  if (!after(rest, WEAK).length && !after(rest, STRONG).length) {
    const bare = candidate(rest);
    if (fits(bare, "bare")) return called(bare, text);
  }
  // "It's me, Mario"
  const later = rest.split(/[,.!?;،]\s*/).slice(1).map(candidate).find((w) => w.length < 3 && w.length > 0 && w.every((x) => !isLower(x)) && fits(w, "bare"));
  return later ? called(later, text) : null;
}
