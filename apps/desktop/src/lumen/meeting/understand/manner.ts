// How she puts things is a point in a field of three by three: from plain to kind, and from short to full. The id of a
// place is "<warmth><length>", each 0 to 2. A sentence may name both sides, or one of them ("plain"), and then the
// other stays as it is; and it may only push the point: "a little kinder", "not so long", "much shorter".

import { waysOf } from "./named";
import type { Sentence } from "./sentence";
import { isContent } from "./small";
import type { Choice } from "./types";

type Side = "warmth" | "length";
type Level = 0 | 1 | 2;
/** A word goes to a place on its side, or pushes from wherever the point is. */
type Pull = { side: Side; to: Level } | { side: Side; by: 1 | -1 };

const words = new Map<string, Pull>();
const put = (list: string, pull: Pull): void => list.split(" ").forEach((w) => words.set(w, pull));

put("plain plainly plainest direct directly neutral factual sober dry businesslike professional formal formally unemotional objective مباشر مباشره بسيط بسيطه عاديه رسميه", { side: "warmth", to: 0 });
put("even balanced moderate متوازن متوازنه معتدل معتدله", { side: "warmth", to: 1 });
put(
  "kind kindly kindest warm warmly warmest friendly friendliest gentle gently gentlest nicest soft softly caring cheerful personal casual encouraging empathetic humane لطيف لطيفه ودود ودوده وديه دافئ دافئه",
  { side: "warmth", to: 2 },
);
put("kinder warmer friendlier gentler nicer softer sweeter الطف ادفا", { side: "warmth", by: 1 });
put("plainer colder drier dryer cooler", { side: "warmth", by: -1 });
put("short shortest brief briefly briefest concise terse crisp compact succinct موجز موجزه قصير قصيره مختصر مختصره باختصار", { side: "length", to: 0 });
put("full fullest fully long longest detailed thorough thoroughly complete elaborate extensive طويل طويله مفصل مفصله كامل كامله", { side: "length", to: 2 });
put("shorter briefer اقصر", { side: "length", by: -1 });
put("longer fuller اطول", { side: "length", by: 1 });

/** Only when she is told to be so. "That's nice" is praise, and "it's cold" may be about the weather. */
const TOLD: readonly (readonly [string, Pull])[] = [
  ["nice", { side: "warmth", to: 2 }],
  ["sweet", { side: "warmth", to: 2 }],
  ["human", { side: "warmth", to: 2 }],
  ["cold", { side: "warmth", to: 0 }],
];
const TELLS = new Set("be sound more less too so stay talk speak".split(" "));

/** What is said in several words, in the one word that means it here. */
const SAME: readonly (readonly [RegExp, string])[] = [
  [/ (?:the |right |exactly |somewhere )*(?:in the middle|the middle(?: one)?|half ?way|in between|normal|average|medium|standard|في الوسط)(?= )/g, " BOTH"],
  [/ matter of fact(?= )/g, " factual"],
  [/ (?:don't|no) (?:sugarcoat|sugar coat|sugar coating|fluff|frills|nonsense|small talk|chit chat|flattery)(?: it| anything)?(?= )/g, " plain"],
  [/ like (?:to |with )?(?:a |my )?(?:good |old |best )?friends?(?= )/g, " kind"],
  // "I don't like long answers", "I hate long emails"
  [/ (?:don't|do not|didn't|never|hate|can't stand) (?:(?:really|like|want|need|love|read|have|time|for|any|the|to|get) )*(?=\S+ (?:answers?|texts?|messages?|mails?|emails?|sentences?|replies)\b)/g, " not "],
  [/ (?:just|only) the facts(?= )| facts only(?= )/g, " plain"],
  [/ (?:straight )?to the point(?= )| in (?:just )?(?:a few|two|three|one|a couple of) (?:words|sentences?|lines?)(?= )| (?:just|only) (?:the headlines?|one sentence|one line)(?= )/g, " short"],
  [/ (?:the )?(?:whole|full|entire|complete) story(?= )| in (?:great |more |full )?detail(?= )| (?:with |give me )?(?:all|every) (?:the |of the )?details?(?= )| in full(?= )| بالتفصيل(?= )/g, " full"],
  [/ too (?:much(?: text| talk| talking| detail)?|many (?:words|details))(?= )| so many words(?= )/g, " too long"],
  [/ (?:more|extra) (?:details?|words|text|information|info|context)(?= )| not enough(?: details?| words| text)?(?= )| اكثر تفصيلا(?= )/g, " longer"],
  [/ (?:less|fewer) (?:details?|words|text|information|info|talk|talking)(?= )| اكثر ايجازا(?= )/g, " shorter"],
];
/** Between "not" or "much" and the word they belong to. */
const DEGREES = new Set("so that very super extremely incredibly quite really a an bit little lot lots much way far too not less more no isn't don't be rather pretty even slightly somewhat any as extra always اكثر اقل ليس جدا قليلا".split(" "));
/** What is talked about when somebody talks about this. */
const SUBJECT = new Set("answer answers sentence sentences text texts mail mails email emails possible reply replies tone message messages voice words style way talk talking speak speaking sound sounds write writing keep keeping make stay tell put things everything always اجاباتك كلامك ابقي كوني تكلمي".split(" "));

/** "My emails are short", "I talk too much": they speak of themselves. */
const THEIRS = / my | i (?:\S+ )?(?:talk|speak|write|say|use|type|am|tend) | i'm (?:(?:too|so|very|quite|rather|really|always|a|an|not) )*(?:direct|short|plain|kind|formal|professional|friendly|warm|cold|soft|sober|dry) /;

export interface Moved {
  /** The place the point goes to. */
  id: string;
  /** The words that said it. */
  said: string;
  /** Nothing else was in it. */
  whole: boolean;
}

const level = (n: number): Level => Math.max(0, Math.min(2, n)) as Level;
const MIDDLE = "11";

/** One word and what stands before it: "not so kind" goes one step away from kind, "much kinder" two towards it. */
function pushed(pull: Pull, now: number, degrees: readonly string[]): Level | null {
  const has = (...w: readonly string[]) => w.some((x) => degrees.includes(x));
  const far = has("much", "lot", "lots", "way", "far", "جدا") ? 2 : 1;
  const away = has("not", "less", "too", "isn't", "don't", "no", "اقل", "ليس");
  // "kinder, but not longer": it stays as long as it is
  if ("by" in pull) return level(away ? now : now + pull.by * far);
  if (pull.to === 1) return away ? null : 1;
  const towards = pull.to === 0 ? -1 : 1;
  if (away) return has("more") ? null : level(now - towards * far);
  if (has("more", "bit", "little", "slightly", "somewhat", "اكثر", "قليلا")) return level(now + towards * far);
  return pull.to;
}

const pullOf = (list: readonly string[], i: number): Pull | undefined => {
  const word = list[i]!;
  // "what kind of", "kind of": not the kind that is meant
  if (word === "kind" && (list[i + 1] === "of" || /^(?:what|which|some|any|that|this)$/.test(list[i - 1] ?? ""))) return undefined;
  return words.get(word) ?? (TELLS.has(list[i - 1] ?? "") ? TOLD.find(([w]) => w === word)?.[1] : undefined);
};

/** Where the point goes, or null when the words say nothing about it. `now`: where it is. */
export function moved(said: readonly string[], now: string = MIDDLE): Moved | null {
  const t = SAME.reduce((s, [from, to]) => s.replace(from, to), ` ${said.join(" ")} `);
  const list = t.trim().split(" ");
  const at: Record<Side, Level> = { warmth: level(Number(now[0])), length: level(Number(now[1])) };
  const used = new Set<number>();
  const ends: Record<Side, Set<Level>> = { warmth: new Set(), length: new Set() };
  for (let i = 0; i < list.length; i++) {
    const word = list[i]!;
    if (word === "BOTH") {
      at.warmth = at.length = 1;
      used.add(i);
      continue;
    }
    let from = i;
    while (from > 0 && DEGREES.has(list[from - 1]!)) from -= 1;
    const degrees = list.slice(from, i);
    const pull = pullOf(list, i);
    // "a bit more" and "less" stand for the length when nothing follows that they could belong to
    const bare = /^(?:more|less|اكثر|اقل)$/.test(word) && list.slice(i + 1).every((w) => /^(?:please|then|now|maybe|though|thanks)$/.test(w));
    if (!pull && !bare) continue;
    const next = pull ? pushed(pull, at[pull.side], degrees) : level(at.length + (/^(?:more|اكثر)$/.test(word) ? 1 : -1) * (degrees.includes("much") || degrees.includes("lot") ? 2 : 1));
    if (next === null) return null;
    const side = pull?.side ?? "length";
    at[side] = next;
    if (pull && "to" in pull && next === pull.to) ends[side].add(next);
    for (let k = from; k <= i; k++) used.add(k);
  }
  if (!used.size) return null;
  // "friendly but professional" is neither of the two ends
  for (const side of ["warmth", "length"] as const) if (ends[side].has(0) && ends[side].has(2)) at[side] = 1;
  const rest = list.filter((w, i) => !used.has(i) && !SUBJECT.has(w));
  return { id: `${at.warmth}${at.length}`, said: list.filter((_, i) => used.has(i)).join(" "), whole: !rest.some(isContent) && !(THEIRS.test(t) && !list.includes("friend")) };
}

/** What stands on the page at a place names both sides ("Kind and short"), or only the warmth, and the length stays. */
export function placeCalled(s: Sentence, choices: readonly Choice[], now: string = MIDDLE): string | null {
  const found = waysOf("manner", choices).find((w) => s.cores.includes(w.words.join(" ")))?.id;
  if (!found || !/^[0-2][0-2]$/.test(found)) return null;
  return found[1] === "1" ? `${found[0]}${now[1] ?? "1"}` : found;
}
