// A sentence as everything in this folder looks at it: small letters, single spaces, no marks, one spelling for what
// people write in several ways, and the parts it falls into. English and Arabic go through the same door, so every
// list of words here holds both, and nothing has to know which language it was.

/** Nobody answers with more than this. A pasted page is read by its beginning; whoever keeps the text keeps all of it. */
const READ_MOST = 600;

/** What carries no meaning of its own, spelled in many ways, or written together or apart. */
const SPELLED = new Map(
  Object.entries({
    ok: "okay",
    okey: "okay",
    yea: "yeah",
    yeh: "yeah",
    yah: "yeah",
    ya: "yeah",
    yup: "yep",
    dont: "don't",
    cant: "can't",
    cannot: "can't",
    wont: "won't",
    isnt: "isn't",
    doesnt: "doesn't",
    didnt: "didn't",
    havent: "haven't",
    couldnt: "couldn't",
    wouldnt: "wouldn't",
    shouldnt: "shouldn't",
    im: "i'm",
    ive: "i've",
    id: "i'd",
    ill: "i'll",
    its: "it's",
    youre: "you're",
    thats: "that's",
    whats: "what's",
    wheres: "where's",
    whos: "who's",
    hows: "how's",
    theres: "there's",
    lets: "let's",
    gonna: "going to",
    wanna: "want to",
    lemme: "let me",
    gimme: "give me",
    dunno: "don't know",
    idk: "i don't know",
    idc: "i don't care",
    nvm: "never mind",
    lol: "",
    pls: "please",
    plz: "please",
    thx: "thanks",
    u: "you",
    color: "colour",
    favorite: "favourite",
    chatgbt: "chatgpt",
    chatgtp: "chatgpt",
  }),
);

/** "I do not know" and "that is right", written out: whoever learned English as a second language often types it so.
 *  "Yes, it is" and "as it is" stay, they have no short form. */
const WRITTEN_OUT: readonly (readonly [RegExp, string])[] = [
  [/ will not(?= )/g, " won't"],
  [/ (do|does|did|would|could|should|have|has) not(?= )/g, " $1n't"],
  [/ let us (?=[^|])/g, " let's "],
  [/ i am (?=[^|])/g, " i'm "],
  [/ (you|we|they) are (?=[^|])/g, " $1're "],
  [/(?<! as) (it|that|he|she|what|who|where|how|there|here) is (?=[^|])/g, " $1's "],
  [/ (i|you|we|they|he|she|it|that) will (?=[^|])/g, " $1'll "],
  [/ (i|you|we|they|he|she) would (?=[^|])/g, " $1'd "],
];

const PLACED = "this|that|last|next|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|hooded|left|right|two|three|four|five|six|seven|eight|nine|ten|eleven";
/**
 * Names in one spelling, and what the ears write for the small words that stand in nearly every answer. Heard on
 * 27 Dec 2026 with made-up voices: "no weight, the other one" in every clean clip, and with a Slavic accent "disvan",
 * "debt van", "the eight ones", "D11 van", "sow me narrator".
 */
const TOGETHER: readonly (readonly [RegExp, string])[] = [
  [/ (?:chat|chad) (?:gpt|gbt|gtp|g p t|g b t|g p d|jpt|gp)(?= )/g, " chatgpt"],
  [/ open ai(?= )/g, " openai"],
  [/ g mail(?= )/g, " gmail"],
  [/ all right(?= )/g, " alright"],
  // "n/a"
  [/^ n a $/g, " none "],
  [/ can not(?= )/g, " can't"],
  [/ no weight(?= )/g, " no wait"],
  [/ outer (?=one |van )/g, " other "],
  [/ (?:disvan|dysven|dis van)(?= )/g, " this one"],
  [/ (?:debt|dat|dut|dot|dead) (?:van|fan|vans)(?= )/g, " that one"],
  [/(?: the| to)? (?:d?less|d?west|d?lest|delast|deleste) (?=van |fan )/g, " the last "],
  [/ the tent (?=van |one )/g, " the tenth "],
  [new RegExp(` d ?(\\d{1,2}|${PLACED}) (?=van |fan )`, "g"), " the $1 "],
  [new RegExp(` (\\d{1,2}|${PLACED}) (?:van|vans|van's|fan|fans|ban|one's|ones)(?= )`, "g"), " $1 one"],
  [/ other van(?= )/g, " other one"],
  [/ (?:sow me|somy|chomi|chomey)(?= )/g, " show me"],
  [/ (?:of|all) dem(?= )/g, " of them"],
  [/ van second(?= )/g, " one second"],
  // conditions that are only polite: "dark, if you don't mind", "if I have to choose, the birds"
  [/ if (?:(?:it's |that's |this is |at all )?(?:possible|okay|alright)|you (?:don't mind|can|could|like|want|please|may|have to)|i (?:may|can|could)|(?:i|we) (?:have to|had to|must) (?:choose|pick|decide|say))(?= )/g, " please"],
];

const FOLDED = new Map([
  ["ى", "ي"],
  ["ی", "ي"],
  ["ة", "ه"],
  ["ک", "ك"],
  ["’", "'"],
  ["‘", "'"],
  ["`", "'"],
  ["´", "'"],
  ["ʼ", "'"],
]);
const DIGIT_ZERO = { arabic: 0x660, persian: 0x6f0 };

function digit(c: string): string {
  const code = c.charCodeAt(0);
  return String(code - (code >= DIGIT_ZERO.persian ? DIGIT_ZERO.persian : DIGIT_ZERO.arabic));
}

/** Small letters without accents, Arabic without its vowel signs and with one alef, and "yesss" is "yes". */
const letters = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\p{M}\u0640]/gu, "")
    .replace(/(\p{L})\1{2,}/gu, "$1")
    .replace(/[ىیةک’‘`´ʼ]/g, (c) => FOLDED.get(c) ?? c)
    .replace(/[٠-٩۰-۹]/g, digit);

/** Where a new part begins. A point only counts before a space, so that "10.30" stays one word. */
const MARKS = /[,;!?…،؛؟\n]+|[.:]+(?=\s|$)|\s[-–—]+(?=\s)|[–—]+/g;
const MARK = "|";

/** "Chat G. P. T.": the point after a single letter ends nothing. */
const INITIAL = /(?<=(?:^|[\s.])\p{L})\.(?=[\s.]|$)/gu;

/** The plain words of a text, with a bar where a mark stood. */
function pieces(text: string): string[] {
  const words = letters(text)
    .replace(INITIAL, " ")
    .replace(MARKS, ` ${MARK} `)
    .replace(/[^\p{L}\p{N}$'| ]/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .map((w) => SPELLED.get(w) ?? w);
  const joined = [...WRITTEN_OUT, ...TOGETHER].reduce((t, [from, to]) => t.replace(from, to), ` ${words.join(" ")} `);
  return joined.split(" ").filter(Boolean);
}

/** A text as the lists of words hold it: " Stop listening! " is "stop listening". */
export const plain = (text: string): string =>
  pieces(text)
    .filter((w) => w !== MARK)
    .join(" ");

export interface Sentence {
  /** As it was said, without the space around it. */
  raw: string;
  words: readonly string[];
  /** The part each word stands in: a mark, "and" or "but" begins a new one. */
  part: readonly number[];
  /** The words in one piece with a space on either side, so that " back " is a word and never a part of one. */
  t: string;
  /** The same without what people put around what they mean: "Um, could you go back, please?" holds "go back". */
  cores: readonly string[];
  /** It is put as a question. */
  asks: boolean;
}

const JOINS = new Set(["and", "but", "then", "or", "also", "plus", "because", "though", "although", "لكن", "ولكن", "ثم", "او", "بس", "لان"]);
/** "Anything but Ink" is one thought. */
const BUT_OF = new Set(["anything", "everything", "anyone", "everyone", "any", "all", "nothing", "none"]);

const NO = new Set(["no", "nope", "nah", "لا"]);
/** After these a "no" stands for itself, even where the ears wrote no comma: "no the smoke" corrects, "no smoke" refuses. */
const AFTER_NO = new Set("the i i'd i'll i'm i've let's take use it's that's wait sorry actually rather please show this that my we you make go give".split(" "));

/** In noise the ears write the same words again and again, the last time only a piece of them: "flock, flock, f". */
function once(words: string[]): string[] {
  for (let from = 0; from < words.length - 1; from++)
    for (let k = 1; from + 2 * k <= words.length; k++) {
      let end = from + k;
      while (end < words.length && words[end] === words[end - k]) end += 1;
      const rounds = Math.floor((end - from) / k);
      if (rounds < 2) continue;
      const broken = end === words.length || (end === words.length - 1 && words[end - k]!.startsWith(words[end]!));
      return once([...words.slice(0, from + k), ...(broken ? [] : words.slice(from + rounds * k))]);
    }
  return words;
}

/** The words without their echo, and the part each of them stands in. */
function parted(text: string): { words: string[]; part: number[] } {
  const all = pieces(text);
  const said = once(all.filter((w) => w !== MARK));
  const words: string[] = [];
  const part: number[] = [];
  let at = 0;
  for (const w of all) {
    if (w === MARK) at += 1;
    if (w !== said[words.length]) continue;
    const before = words[words.length - 1] ?? "";
    const joins = JOINS.has(w) && words.length > 0 && !(w === "but" && BUT_OF.has(before));
    const corrects = NO.has(before) && AFTER_NO.has(w) && part[words.length - 1] === at;
    if (joins || corrects) at += 1;
    words.push(w);
    part.push(at);
  }
  return { words, part };
}

export function sentence(text: string): Sentence {
  const raw = text.trim();
  const { words, part } = parted(raw.slice(0, READ_MOST));
  const t = ` ${words.join(" ")} `;
  const own = words.map((w, i) => (NO.has(w) && i + 1 < words.length && part[i] !== part[i + 1] ? `${w},` : w));
  return { raw, words, part, t, cores: coresOf(` ${own.join(" ")} `), asks: asksOf(raw, t) };
}

/** Each part as a sentence of its own, without the "and" that joined it to the one before. */
export function partsOf(s: Sentence): Sentence[] {
  const all: Sentence[] = [];
  for (let from = 0; from < s.words.length; ) {
    const to = s.part.lastIndexOf(s.part[from]!) + 1;
    const words = s.words.slice(to - from > 1 && JOINS.has(s.words[from]!) ? from + 1 : from, to);
    const t = ` ${words.join(" ")} `;
    all.push({ raw: words.join(" "), words, part: words.map(() => 0), t, cores: coresOf(t), asks: QUESTION.test(lead(t)) });
    from = to;
  }
  return all;
}

// ---------- the words around what somebody means ----------

/** They only get attention, or fill the time until the sentence is ready. */
const ATTENTION = [
  "u+m+|u+h+|[uea]+h+m+|e+r+m*|h+m+|m+m+|o+h+|a+h+|well|so|okay|alright|now|and|but|also|sorry|excuse me|pardon me|hey|hi|hello|athena|look|listen",
  "just|actually|honestly|basically|in short|to be honest|you know|you know what|i mean|wait|hold on|hang on|one moment|one second|just a second|quick question|one question",
  "طيب|حسنا|اذن|يعني|والله|يا اثينا|اثينا|عفوا|لحظه",
];
/** They make a wish polite, or a decision careful. */
const POLITE = [
  "please|maybe|perhaps|probably|something|then|i think|i guess|i suppose|i believe|i'd say|i would say|let's|let us|can you|could you|would you|will you",
  "can we|could we|can i|could i|may i|should we|shall we|i want to|i'd like to|i would like to|i need to|i have to|i want you to|i'd like you to",
  "i want|i'd like|i would like|i prefer|i'd prefer|i take|i'll take|i'd take|i'll have|i'd have|give me|let's take|let us take|i choose|i'll choose|i pick|i'll pick|i'll go with|i'd go with|i go with|let's go with",
  "i would like you to|you can|you could|you may|we can|we could|let me|i'll|i will|i'd|i would|yes|yeah|yep|no,|nope,|nah,|لا,|thanks|thank you",
  "من فضلك|لو سمحت|لو سمحتي|رجاء|ارجوك|ممكن|هل يمكنك ان|هل يمكنك|هل تستطيعين ان|اريد ان|اود ان|اعتقد|اظن|ربما|نعم|شكرا",
];
const AFTER = [
  "please|thanks|thank you|athena|then|now|right now|for now|for me|i think|i guess|i suppose",
  "okay|yeah|you know|a bit|a little|for a while|will you|would you|can you|could you|actually|maybe|instead|too|as well|though|honestly|my dear|dear",
  // what the ears add when a word fades out
  "uh|um|eh|huh|a|and|sir",
  "من فضلك|لو سمحت|لو سمحتي|رجاء|شكرا|الان|يا اثينا|اثينا|حاليا",
];

/** The longest first, so that "i want you to" is taken off as a whole. */
const anyOf = (...lists: readonly string[][]): string =>
  lists
    .flat()
    .flatMap((l) => l.split("|"))
    .sort((a, b) => b.length - a.length)
    .join("|");

const LEAD = new RegExp(`^ (?:${anyOf(ATTENTION)}) `);
const HEAD = new RegExp(`^ (?:${anyOf(ATTENTION, POLITE)}) `);
const TAIL = new RegExp(` (?:${anyOf(AFTER)}) $`);

/** The sentence, and the sentence with one more of these words gone, until nothing else would be left. */
function peel(t: string, what: RegExp): string[] {
  const all = [t];
  for (let now = t; all.length < 7; ) {
    const next = now.replace(what, " ");
    if (next === now || !next.trim()) break;
    all.push(next);
    now = next;
  }
  return all;
}

const coresOf = (t: string): string[] => [...new Set(peel(t, HEAD).flatMap((h) => peel(h, TAIL)).map((c) => c.trim().replace(/,/g, "")))];

/** The sentence from its first word that means something: "oh, wait, is it safe" is "is it safe". */
export const lead = (t: string): string => peel(t, LEAD).at(-1)!;

// ---------- is it a question ----------

const NOBODY_YET = "be|do|like|love|have|say|tell|decide|prefer|rather|go|not|also|still|just|take|use|choose|pick|keep|make";
const PEOPLE = "i|you|we|they|these|those|people";
const LOOKS = "nice|cute|lovely|beautiful|pretty|sweet|funny|cool|strange|weird";
const QUESTION = new RegExp(
  [
    // "what a lovely bird" and "how nice" are no questions, and neither is "what you think is best"
    `^ (?:what|who|whose|whom|how|which)(?= )(?! an? | (?:${LOOKS}) $)(?! (?:i|you|we|they|he|she|it) )`,
    "^ (?:what's|who's|where's|how's|when's) ",
    "^ (?:when|where) (?:is|are|am|was|were|do|does|did|will|would|can|could|should|shall|has|have) ",
    "^ (?:why|how come) | (?:when|where) $",
    `^ (?:is|are|was|were|does|did|has|isn't|aren't|doesn't|didn't|am) (?!(?:${LOOKS}|fine|good|okay|perfect|great|right|enough|not) )\\S`,
    `^ (?:can|could|will|would|should|shall|may|might|must|can't|couldn't|won't|wouldn't|shouldn't) (?!(?:${NOBODY_YET}) )\\S`,
    `^ (?:do|don't|have|haven't) (?:${PEOPLE}) `,
    "^ (?:هل|ماذا|لماذا|كيف|متي|اين|كم|بكم|اي|ليش|ليه|شو|وين|مين|ايش|ما هو|ما هي|ما هذا|ما هذه|ما الذي|ما الفرق|ما معني|ما اسمك|من انت|من هو|من هي|من صنعك) ",
  ].join("|"),
);

const asksOf = (raw: string, t: string): boolean => /[?؟][\s"'”’)]*$/.test(raw) || QUESTION.test(lead(t));

/** It is put as a question. What is only shaped like one ("could you go back") is one too; whoever asks looks for that first. */
export const asks = (text: string): boolean => sentence(text).asks;

// ---------- small helpers ----------

export const cap = (text: string): string => (text ? text[0]!.toUpperCase() + text.slice(1) : "");
