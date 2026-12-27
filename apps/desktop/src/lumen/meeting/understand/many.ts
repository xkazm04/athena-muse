// Several things in one breath ("Use Claude, keep it short, and make it dark"), or one thing for another step than the
// open one. Every one of them changes her without being asked about again, so a part of the sentence counts only when it
// asks for something (tells.ts), and says clearly what it is about: the names of the forms are everyday words, "short"
// may be a trip, and "dark" the night.

import type { StepId } from "../kept";
import { choose, isName, REQUEST, SHOWN } from "./choice";
import { moved } from "./manner";
import { waysOf, wordsNamed } from "./named";
import { wantsToKnow } from "./questions";
import { partsOf, sentence, type Sentence } from "./sentence";
import { isContent, REFUSES, SEES } from "./small";
import { likes, tells } from "./tells";
import type { Asked, Choice, Meaning } from "./types";

interface Entry {
  step: StepId;
  id: string;
}

/** What has to stand in a part before a word in it is taken for a choice of that step. */
const ABOUT_IT = {
  engine: / (?:use|using|(?:go|going|start|think|run|stay) with|take|pick|choose|start|run|go|switch|want|prefer|like|give me|engine|mind|model|استخدمي|اريد|مع) /,
  /** "I want it on this computer" may be about anything they have. */
  local: / (?:run|runs|running|think|thinking|use|work|stay|switch|go with|take|engine|mind|model) /,
  voice: / (?:voice|voices|accent|صوت|بصوت) /,
  sound: / (?:sound|speak|talk) (?:like|as) /,
  light: / (?:make|keep|set|turn|switch|put|go|change|use|want|like|prefer|have|leave|start|(?:should|must|has to|needs to) be|اجعليه|اجعليها|اريد) /,
  turned: / (?:should|must|has to|needs to) be | (?:make|turn|set|switch|keep|put|change) (?:it|everything|all|this|yourself|to|the (?:light|page|screen|window|colours?|theme|background))(?: \S+){0,2} | (?:mode|theme|light|background|colours?|screen) /,
  form: / (?:be(?! (?:nice|fine|good|great|cool|better|okay|lovely|perfect|beautiful|wonderful|enough))|become|looks? like|looking like|appear as|(?:show|dress|turn|change) (?:yourself |up |dressed )?(?:as|into|to)|switch to|(?:see|have|want|like|keep|show me) you (?:as|to be|to look like)|your (?:form|shape|looks?|body|face)|كوني) /,
  manner: / (?:keep it|be|stay|talk|speak|sound|write|reply|answer|answers|replies|sentences|messages|tone|make it|put it|tell me|كوني|ابقي|تكلمي|اجاباتك) /,
  hear: /^(?! (?:it's|it is|that's|that is) ).*(?: (?:only|just) text(?! (?:messages?|files?|mails?|emails?|here|there)) | text only | (?:i|i'll) (?:type|write) (?:and )?you (?:talk|speak) | you (?:talk|speak) (?:and )?i (?:type|write) |نص فقط)/,
} as const;

/** Said of the day outside or of the work, far more often than of her light. */
const EVERYDAY = new Set("night day evening morning sun light warm cool brown blue daytime clock paper".split(" "));
/** People have these names, too. */
const PEOPLE = new Set("bella emma michael george".split(" "));
const TAKEN = / (?:use|take|pick|choose|want|like|prefer) /;
/** "Your answers are too long" says how they should be, and "tell me the truth" may be about anything. */
const TOO = / (?:too|not \S+ enough|not enough) /;
/** Said at any other time, "warn me first" is about the money, "don't push me" about the hurry, "keep it to yourself" about a secret, and "go along" may mean "go on". */
const OF_ARGUING = /push back|pushback|argu|disagree|contradict|challenge|devil's advocate|convince me|weak|i'm wrong/;

/** The ones a part names, by the words that fit all of them together. */
const allOf = (part: Sentence, step: StepId, choices: readonly Choice[] | undefined, keep: (words: readonly string[]) => boolean = () => true): { ids: readonly string[]; words: readonly string[] } | null => {
  if (!choices) return null;
  // what counts only as a whole answer ("do it") is one at its own step, and nowhere else
  const ways = waysOf(step, choices).filter((w) => !w.alone);
  const found = wordsNamed(part, ways).filter((n) => isName(part, step, n) && keep(part.words.slice(n.from, n.to)));
  // two words for one voice: "a man with a British accent"
  const ids = found.reduce<readonly string[]>((all, n) => (all.length ? all.filter((id) => n.ids.includes(id)) : n.ids), []);
  return ids.length ? { ids, words: found.flatMap((n) => part.words.slice(n.from, n.to)) } : null;
};
/** The one a part names. "A British voice" is two of them, and nobody has said which. */
const named = (...of: Parameters<typeof allOf>): { id: string; words: readonly string[] } | null => {
  const found = allOf(...of);
  return found?.ids.length === 1 ? { id: found.ids[0]!, words: found.words } : null;
};
/** And what is no choice at its own step is none from elsewhere: "can I use Claude?", "don't try to convince me". */
const taken = (...of: Parameters<typeof allOf>): { id: string; words: readonly string[] } | null => {
  const [part, step, choices] = of;
  const found = named(...of);
  const m = found && choose(part, { step, choices: choices ?? [], can: { back: true, later: true, skip: true, decide: true }, settled: [] });
  return m?.kind === "pick" && m.id === found?.id && (!m.first || SHOWN.has(step)) ? found : null;
};

/** How it is said that somebody should sound like somebody. */
const VERBS = "sound sounds speak talk".split(" ");
const DISLIKES = / (?:(?:don't|do not|didn't) (?:\S+ )?(?:like|love|enjoy)|hate|can't stand|not (?:a|an|the|this|that|your)) /;
/** Louder or slower is no other voice. */
const TOO_MUCH = / your (?:voice|accent) (?:\S+ ){1,3}?too (?!(?:loud|quiet|silent|soft|fast|quick|slow) )/;

/** "A woman's voice", "your voice is too deep", "I don't like the American accent": they want another one, and have to hear which there are. */
function wantsVoices(part: Sentence, asked: Asked): boolean {
  if (asked.step === "voice" || !(ABOUT_IT.voice.test(part.t) || ABOUT_IT.sound.test(part.t)) || part.words.some((w) => /^(?:my|keep|stay|leave|mind)$/.test(w))) return false;
  const found = allOf(part, "voice", asked.all?.voice);
  const rest = part.words.filter((w) => !found?.words.includes(w) && !VERBS.includes(w) && isContent(w));
  if (TOO_MUCH.test(part.t)) return rest.length < 2;
  if (/ (?:first|second|third|fourth|fifth|last|other|previous) voice /.test(part.t)) return !tells(part);
  if (rest.length || likes(part)) return false;
  return DISLIKES.test(part.t) || (found !== null && found.ids.length > 1 && !tells(part) && !part.words.some((w) => REFUSES.has(w)));
}

/** What one part decides, and the words that said it. */
function decided(part: Sentence, asked: Asked, now: string | undefined, asks: boolean): (Entry & { words: readonly string[] }) | null {
  const all = asked.all ?? {};
  const t = part.t;
  const refused = part.words.some((w) => REFUSES.has(w));
  const as = (step: StepId, found: { id: string; words: readonly string[] } | null) => found && { step, ...found };
  if (!refused && ABOUT_IT.hear.test(t)) return as("hear", taken(part, "hear", all.hear));
  if (tells(part) && !TOO.test(t)) return null;
  if (asked.step === "manner" || (all.manner && ABOUT_IT.manner.test(t))) {
    const to = moved(part.words, now);
    if (to?.whole) return { step: "manner", id: to.id, words: part.words };
  }
  if (tells(part)) return null;
  const candour = as("candour", taken(part, "candour", all.candour, (w) => OF_ARGUING.test(w.join(" "))));
  // "will you argue with me when I'm wrong?" asks how she is
  if (candour) return asks ? null : candour;
  if (refused) return null;
  if (!likes(part)) {
    // "low voice, please" may ask her to be quiet
    if (ABOUT_IT.voice.test(t)) return as("voice", taken(part, "voice", all.voice, (w) => w[0] !== "low"));
    if (ABOUT_IT.sound.test(t)) {
      const like = named(part, "voice", all.voice);
      return as("voice", like && { ...like, words: [...like.words, ...VERBS] });
    }
    const other =
      (ABOUT_IT.form.test(t) && as("form", taken(part, "form", all.form))) ||
      (ABOUT_IT.engine.test(t) && as("engine", taken(part, "engine", all.engine))) ||
      (TAKEN.test(t) && as("voice", taken(part, "voice", all.voice, (w) => PEOPLE.has(w[0]!))));
    if (other) return other.id === "local" && !ABOUT_IT.local.test(t) ? null : other;
  }
  if (ABOUT_IT.light.test(t)) {
    const turned = ABOUT_IT.turned.test(t);
    return as("light", taken(part, "light", all.light, (w) => turned || w.length > 1 || !EVERYDAY.has(w[0]!)));
  }
  return null;
}

/** A part of nothing but manner: "and plain", after "keep it short". */
const onlyManner = (part: Sentence, now: string | undefined): string | null => {
  const to = moved(part.words, now);
  return to?.whole && to.said.split(" ").length === part.words.length ? to.id : null;
};

/** Here the person's own words are the answer. "Make it dark" and "use Claude" are no wish; "write shorter mails" is one. */
const OWN_WORDS: ReadonlySet<StepId> = new Set<StepId>(["name", "wish"]);
const NO_WISH: ReadonlySet<StepId> = new Set<StepId>(["engine", "light"]);

/** "Claude, because it's the first": a reason decides nothing. */
const REASON = /[\s,]+because\s.*$/isu;

/** The things a sentence decides for steps that are not open, together with an answer for the open one; or null. */
export function several(said: Sentence, asked: Asked): Meaning | null {
  const s = said.t.includes(" because ") ? sentence(said.raw.replace(REASON, "")) : said;
  if (!asked.all || (wantsToKnow(s) && !REQUEST.test(s.t))) return null;
  if (asked.settled.includes("voice") && !OWN_WORDS.has(asked.step) && partsOf(s).length === 1 && wantsVoices(partsOf(s)[0]!, asked)) return { kind: "go", step: "voice" };
  const set: Partial<Record<StepId, string>> = {};
  let strange = 0;
  let told = false;
  let manner = asked.now?.manner;
  // "I type, you talk" is one thing in two parts
  const parts = asked.step !== "hear" && ABOUT_IT.hear.test(s.t) ? [s] : partsOf(s);
  for (const part of parts) {
    const here = asked.step === "manner" ? [] : wordsNamed(part, waysOf(asked.step, asked.choices));
    // "push back" has a word of seeing in its own name
    const sees = part.words.some((w, i) => SEES.has(w) && !here.some((n) => i >= n.from && i < n.to));
    const own = asked.step === "manner" || sees ? null : choose(part, asked);
    if (own?.kind === "pick" && own.sure > 0.5) {
      set[asked.step] = own.id;
      continue;
    }
    // "short sentences" is a card where she tells how they write, and changes nothing about how she talks
    if (!own && here.length) {
      strange += 1;
      continue;
    }
    const other = decided(part, asked, manner, s.asks);
    const plain = other ? null : onlyManner(part, manner);
    if (other && !part.words.some((w) => !other.words.includes(w) && isContent(w))) {
      set[other.step] = other.id;
      told = true;
    } else if (plain && asked.all.manner && Object.keys(set).length) {
      set.manner = plain;
      // "push back, but kindly": how she disagrees is how she talks. "Emma, warm" only tells of a voice
      told ||= asked.step === "candour";
    } else if (part.words.some(isContent)) strange += 1;
    manner = set.manner ?? manner;
  }
  const steps = Object.keys(set) as StepId[];
  if (!told || (steps.length === 1 && steps[0] === asked.step)) return null;
  if (OWN_WORDS.has(asked.step) && (strange || !(steps.every((step) => NO_WISH.has(step)) || (steps.length > 1 && set.engine)))) return null;
  return steps.length > 1 || !strange ? { kind: "many", set } : null;
}
