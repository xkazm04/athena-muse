// What a sentence tells about a project: when, how long, who comes along, what to leave out, what it may cost. Every
// fact is a piece of the person's own words, only turned round, because she is the one who says it: "my partner" is
// "your partner" to her. What was not said is not there, and nothing is guessed. English only.

import { andList } from "../../locale/format";
import { cap } from "./sentence";

export interface Facts {
  when?: string;
  /** How long it lasts. */
  length?: string;
  who?: string;
  guests?: string;
  /** What to leave out. */
  out?: string;
  money?: string;
  /** What a flat should bring. */
  price?: string;
  where?: string;
  place?: string;
  /** What has to be repaired or painted. */
  fix?: string;
  photos?: "there" | "missing";
  /** What to begin with. */
  first?: string;
  /** When it is finished. */
  done?: string;
}
type Told = Exclude<keyof Facts, "photos">;
/** The same words mean other things in another project: "about eighty" are guests at a wedding. */
export type Project = "japan" | "wedding" | "flat" | "own";

const MONTH = "January|February|March|April|May|June|July|August|September|October|November|December";
/** Typed without a large letter. "May" and "march" are other words, too, unless something of time stands before them. */
const TYPED_MONTH =
  "january|february|april|june|july|august|september|october|november|december|(?<=\\b(?:in|by|until|before|after|next|this|early|late|mid|of|around|from|since) )(?:may|march)";
const SEASON = "spring|summer|autumn|winter";
const WEEKDAY = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const HOLIDAY = "christmas|easter|new year|the new year|thanksgiving|the holidays";
const COUNT =
  "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred|two hundred|a couple of|a few|several|\\d+";
const PEOPLE =
  "wife|husband|partner|girlfriend|boyfriend|fianc[eé]e?|kids?|children|son|sons|daughters?|baby|parents|mother|mom|mum|father|dad|sisters?|brothers?|grandmother|grandfather|grandparents|friends?|best friend|family|team|boss|colleagues?|neighbou?rs?|dog|cat|cousins?|aunt|uncle|in-laws";
const SORT = "little|small|young|big|older|younger|old|oldest|youngest|teenage|grown|best|two|three|four|five|whole|new";
const GROUP = "just|only";
/** Where a thing that was named comes to its end. */
const END =
  "(?=\\s*(?:[,.;:!?]|$|\\b(?:and (?:we|i|he|she|they|it|then|so|also|that|no|not)|but|because|so|since|for|in|on|at|by|until|from|if|when|which|who|that|next|first|this|with|to|please|maybe|probably|we|i|would|will|is|are|was|has)\\b))";

// ---------- their words, turned round ----------

const turned = (s: string): string =>
  s
    .replace(/\bmyself\b/gi, "yourself")
    .replace(/\b(?:my|our)\b/gi, "your")
    .replace(/\b(?:me|I|us|we)\b/g, "you")
    .replace(/\bmine\b/gi, "yours");
const said = (s: string): string => cap(turned(s.replace(/\s+/g, " ").replace(/^[\s,.;:-]+|[\s,.;:!?-]+$/g, "")));
const thing = (s: string): string => cap(said(s).replace(/^(?:the|a|an|some)\s+(?=\S+\s\S)/i, ""));

const ROOM = 38;
const short = (s: string): string => (s.length <= ROOM ? s : `${s.slice(0, ROOM + 1).replace(/\s\S*$/, "")} …`);

const find = (s: string, pattern: string, flags = "i"): string | undefined => new RegExp(pattern, flags).exec(s)?.[1];

// ---------- one fact after the other ----------

const WHEN: readonly (readonly [string, string])[] = [
  [
    `\\b((?:(?:early|late|mid|next|this|around|before|by|until|after|the (?:end|beginning|start|middle) of|end of|beginning of) )*(?:the )?(?:\\d{1,2}(?:st|nd|rd|th)?(?: of)? )?(?:${MONTH}|${TYPED_MONTH})(?: (?:the )?(?:\\d{1,2}(?:st|nd|rd|th)?)(?!\\d))?(?:,? (?:20\\d\\d|next year))?)\\b(?! (?:I|we|be)\\b)`,
    "",
  ],
  [
    `\\b(?:in |for )?((?:(?:early|late|next|this|before|by|until|after|the (?:end|beginning|start) of) )*(?:the )?(?:early |late |next |this |coming )?(?:${SEASON})(?: (?:20\\d\\d|next year|after next))?)\\b(?! (?:house|school|dress|job|coat))`,
    "i",
  ],
  [
    `\\b((?:next|this|within (?:a|the|this|this next)|before the end of (?:the|this|next)) (?:week|weekend|month|year|quarter)|(?:in|within|over) (?:${COUNT}|the next (?:few|two|three)) (?:days?|weeks?|months?|years?)|(?:by|before|at|around|over|after|for) (?:${HOLIDAY})|tomorrow|tonight|(?:on |by |next )?(?:${WEEKDAY}))\\b(?! (?:ago|earlier))`,
    "i",
  ],
];

function when(s: string): string | undefined {
  const found = WHEN.map(([pattern, flags]) => find(s, pattern, flags)).find(Boolean);
  return found
    ?.replace(/^(?:in|on|for|over)\s+(?!\S+ (?:days?|weeks?|months?|years?)\b)/i, "")
    .replace(/^the (?=(?:early|late|next|coming|spring|summer|autumn|winter))/i, "")
    .replace(new RegExp(`\\b(?:${MONTH})\\b`, "gi"), cap);
}

function length(s: string): string | undefined {
  const found = find(
    s,
    `(?<!\\b(?:in|within|over|every|after|before|of) )(?<!next )\\b((?:about |around |almost |only |just |at most |up to )?(?:${COUNT}|a|half a) (?:and a half )?(?:days?|weeks?|nights?|months?|weekends?))\\b(?! (?:ago|before|later|earlier|from|old|away))`,
  );
  return found && !/^(?:a|one) (?:day|night|month)$/i.test(found) ? found : undefined;
}

/** "Me and my partner", "with our two kids": everybody who was named, and the person where they are one of them. */
function company(s: string): string | undefined {
  const all = [
    ...s.matchAll(
      new RegExp(
        `\\b(?:me and |with )?((?:my|our) (?:(?:${SORT}) ){0,3}(?:${PEOPLE})(?:(?:,| and|, and) (?:(?:my|our|the|two|three|a|her|his) )*(?:${PEOPLE}))*)( and (?:me|i))?\\b(?!')`,
        "gi",
      ),
    ),
  ];
  if (!all.length) return find(s, `\\bwith ((?:two|three|four|some|a few|a couple of) (?:${PEOPLE}))\\b`);
  const themselves = /\bme and /i.test(all[0]![0]) || all[0]![2] !== undefined || (/\bwe\b|\bus\b/i.test(s) && !/\bhas to\b|\bhave to be\b/i.test(s));
  const names = [...(themselves ? ["you"] : []), ...all.slice(0, 3).flatMap((m) => m[1]!.split(/,? and |, /i))].slice(0, 5);
  const list = andList(names);
  return list.length > ROOM ? andList(names.map((n) => n.replace(/\b(?:little|small|young|big|whole|best|new) /gi, ""))) : list;
}

function who(s: string): string | undefined {
  return (
    find(s, `\\b((?:just |only )?the (?:two|three|four|five|six) of us|(?:all )?(?:two|three|four|five|six) of us)\\b`) ??
    find(s, `\\b(alone|on my own|by myself|just me|only me)\\b`) ??
    find(s, `\\b((?:${GROUP}) (?:the |our |my )?(?:close )?(?:family|friends)(?: and (?:close )?(?:family|friends))?)\\b`) ??
    company(s)
  );
}

const NOT_OUT = "photos?|photographs?|pictures?|hurry|rush|idea|problem|need|thanks|thank|one|matter|way|doubt|budget|date|dates|plan|plans|preference|limit|longer|worries|clue|more|i|we|not|it|that|the|my|just|actually|wait";
const OUT = new RegExp(
  `\\b(?:(?:without|skip|skipping|avoid|avoiding|leave out|leaving out|do without|don't (?:need|want|care about)(?: to (?:see|go to|visit|do|have))?|not interested in|rather not (?:see|go to|visit|do)|no need for|except(?: for)?|forget about) (?=\\S)|no (?!(?:${NOT_OUT})\\b)|not (?=(?:too|so|that) (?:many|much|long|expensive|crowded|far|big)\\b))((?:the |any |all |all the |big |another )?[\\p{L}' -]{3,42}?)${END}`,
  "giu",
);

/** "Skip Tokyo, no big crowds": the first two, in one line when they fit. */
function out(s: string): string | undefined {
  const all = [...s.matchAll(OUT)]
    .map((m) => m[1]!.replace(/^(?:so|that) (?=many|much|long|expensive|crowded|far|big)/i, "too "))
    .map((x) => ({ text: thing(x), name: /^\p{Lu}/u.test(x) }))
    .filter((x) => x.text.length > 2);
  const [one, two] = all;
  if (!one || !two || one.text.length + two.text.length >= ROOM - 1) return one?.text;
  return `${one.text}, ${two.name ? two.text : two.text[0]!.toLowerCase() + two.text.slice(1)}`;
}

const NUMBER = "a|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|half a|\\d+";
const money = (s: string): string | undefined =>
  find(
    s,
    `((?:about |around |at least |under |up to |over |maybe )?(?:[$€£]\\s?\\d[\\d.,]*\\s?(?:k|thousand|million|m)?|\\d[\\d.,]*\\s?(?:k|thousand|million)?\\s?(?:dollars|euros?|pounds|crowns|czk|eur|usd|korun|bucks)|(?:(?:${NUMBER}) )+(?:hundred |thousand |million )+(?:dollars|euros?|pounds|crowns)?))\\b`,
  );

const NO_PLACE = new RegExp(`^(?:${MONTH}|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Christmas|Easter|Japan|Athena|Claude|I)$`);
function where(s: string, leftOut: string | undefined): string | undefined {
  const found = find(s, "\\b(?:to|in|at|near|around|from|see|visit|visiting|like|love|via|through) ((?:[A-Z][\\p{L}'-]{2,})(?:(?:,? (?:and )?| of )[A-Z][\\p{L}'-]{2,})*)", "u");
  const names = found?.split(/,? and |, /).filter((x) => !NO_PLACE.test(x) && !leftOut?.includes(x));
  return names?.length ? short(andList(names)) : undefined;
}

const PLACE = "garden|barn|church|castle|vineyard|beach|farm|restaurant|hotel|house|chateau|town hall|forest|lake|island|village|boat|park|backyard|mountains?|temple|countryside";
const place = (s: string): string | undefined =>
  find(s, `\\b(?:in|at|on) ((?:a|an|the|my|our|her|his) (?:[\\p{L}'-]+ ){0,2}?(?:${PLACE})(?: (?:of|near|by) [\\p{L}' -]{3,24}?)?)${END}`, "iu");

const REPAIR = "fix|fixing|repair|repairing|paint|painting|repaint|renovate|renovating|replace|replacing|redo|redoing|clean|change";
const repair = (s: string): string | undefined => find(s, `\\b(?:${REPAIR}) ((?:the |all the |some |a |an |my |our )?[\\p{L}' -]{3,34}?)${END}`, "iu");

function photos(s: string): Facts["photos"] {
  if (!/\b(?:photos?|photographs?|pictures?)\b/i.test(s)) return undefined;
  if (/\b(?:no|don't|not|need|without|haven't)\b/i.test(s)) return "missing";
  return /\b(?:have|took|taken|got|already|ready|made)\b/i.test(s) ? "there" : undefined;
}

const first = (s: string): string | undefined =>
  find(s, `\\b(?:start|starting|begin|beginning) with ((?:the |a |an |my |our )?[\\p{L}' -]{3,42}?)${END}`, "iu") ??
  find(s, `\\bfirst (?:comes |is |we need |i need )?((?:the |a |an |my |our )[\\p{L}' -]{3,38}?)${END}`, "iu");

const done = (s: string): string | undefined => find(s, "\\b(?:done|finished|ready|over|complete) (?:when|once|as soon as) ([\\p{L}\\p{N}' -]{4,60}?)\\s*(?:[,.;!?]|$)", "iu");

/** Nobody tells more than this in one breath, and a pasted page should not hold her up. */
const READ_MOST = 1200;

/** Everything a sentence tells about the project. */
export function facts(text: string, project: Project = "own"): Facts {
  const s = ` ${text.slice(0, READ_MOST).replace(/[’`]/g, "'").replace(/\s+/g, " ").trim()} `;
  const found: Facts = {};
  const put = (key: Told, value: string | undefined, how: (s: string) => string = thing) => {
    const v = value && short(how(value));
    if (v && v.length > 1) found[key] ??= v;
  };
  put("when", when(s));
  put("length", length(s));
  const guests = find(s, `\\b((?:about |around |at most |maybe |up to )?(?:${COUNT}) (?:guests?|people|friends|relatives))\\b`);
  const people = who(s) ?? (project === "wedding" ? undefined : guests);
  // at a wedding whoever comes along is a guest; the two of them are not
  if (project !== "wedding") put("who", people);
  put("guests", guests ?? (project === "wedding" ? find(s, `^\\s*((?:about |around |roughly |maybe |at most |up to )?(?:${COUNT}))[\\s.!]*$`) : undefined));
  if (project === "wedding" && people && !/^(?:(?:just |only )?the two|alone|on my own|by myself|just me|only me)/i.test(people)) put("guests", people);
  put("out", out(s));
  put("money", money(s));
  if (project === "flat" && found.money) found.price = found.money;
  const town = where(s, found.out);
  if (town) found.where = town;
  put("place", place(s) ?? town);
  if (found.place) found.where ??= found.place;
  put("fix", repair(s));
  const pictures = photos(s);
  if (pictures) found.photos = pictures;
  put("first", first(s));
  put("done", done(s), said);
  return found;
}
