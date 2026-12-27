// The door in front of the dictionary: numbers, times, money, dates, addresses and signs become words, the way
// a person reads them out. Every letter that is said still knows the written word it came from, so that the word
// on the page can light up when it is heard.

import { cardinal, MONEY, ordinal, year } from "./numbers";

const MONTHS = "January February March April May June July August September October November December".split(" ");
const MONTH = new Map(MONTHS.filter((m) => m !== "May").map((m) => [m.slice(0, 3).toLowerCase(), m]));
MONTH.set("sept", "September");

const UNITS = new Map(
  Object.entries({
    km: "kilometres",
    m: "metres",
    cm: "centimetres",
    mm: "millimetres",
    kg: "kilos",
    g: "grams",
    ml: "millilitres",
    l: "litres",
    gb: "gigabytes",
    mb: "megabytes",
    kb: "kilobytes",
    tb: "terabytes",
    h: "hours",
    hrs: "hours",
    hr: "hours",
    min: "minutes",
    mins: "minutes",
    sec: "seconds",
    ms: "milliseconds",
    "m²": "square metres",
    "°c": "degrees",
    "°f": "degrees Fahrenheit",
    "°": "degrees",
    kč: "crowns",
    czk: "crowns",
    eur: "euros",
    usd: "dollars",
    gbp: "pounds",
  }),
);

const SHORT = new Map(
  Object.entries({
    "e.g.": "for example,",
    "eg.": "for example,",
    "i.e.": "that is,",
    "etc.": "et cetera",
    etc: "et cetera",
    vs: "versus",
    "vs.": "versus",
    "approx.": "about",
    "incl.": "including",
    "mr.": "Mister",
    "mrs.": "Missis",
    "ms.": "Miz",
    "dr.": "Doctor",
    "w/": "with",
    "w/o": "without",
    "24/7": "twenty-four seven",
    "no.1": "number one",
    "1/2": "one half",
    "½": "one half",
    "¼": "a quarter",
    "¾": "three quarters",
    "→": "to",
    "=": "is",
    "≈": "about",
    "~": "about",
    "<": "under",
    ">": "over",
    "×": "by",
  }),
);

const AMOUNT = "\\d[\\d,.]*";
const BIG = /^(million|billion|thousand)\b/i;
const some = (sign: string) => MONEY[sign]![0] + "s";
/** "1 km" is one kilometre. */
const units = (number: string, unit: string) => (number.replace(/\D+$/, "") === "1" ? unit.replace(/s$/, "") : unit);

/** Written text without its markup. The same text is shown and said. */
export function clean(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^<>]{1,80}>/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*•]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/(^|[\s(“"])[*_](\S(?:.*?\S)?)[*_](?=[\s.,;:!?)”"]|$)/g, "$1$2")
    .replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|\uFE0F|\u200D|\u20E3/gu, (m) => (/[0-9#*©®™]/.test(m) ? m : ""))
    .replace(/([\p{L}\d)”"%])[ \t]*\n+\s*(?=\S)/gu, "$1, ")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:!?])/g, "$1")
    .trim();
}

/** `half`: "a" or "p". `named`: the half follows as a word of its own. */
function clock(hours: number, minutes: number, half: string, named = false): string {
  const past = minutes ? ` ${minutes < 10 ? "oh " : ""}${cardinal(minutes)}` : "";
  if (half) return `${cardinal(hours)}${past} ${half === "a" ? "a.m." : "p.m."}`;
  if (past || named) return cardinal(hours) + past;
  if (hours > 12) return cardinal(hours) + " hundred";
  return hours ? cardinal(hours) + " o'clock" : "midnight";
}

/** A word between its neighbours, without the marks around it. */
interface Written {
  word: string;
  small: string;
  before: string;
  after: string;
}

type Rule = (w: Written) => string | null | undefined;

/** Applies a rule where the word looks like this. */
const where =
  (shape: RegExp, say: (m: RegExpExecArray, w: Written) => string | null): Rule =>
  (w) => {
    const m = shape.exec(w.word);
    return m && say(m, w);
  };

const TIMES: Rule[] = [
  where(/^(\d{1,2})[:.](\d{2})([ap])\.?m\.?$/i, (m) => (isTime(m) ? clock(Number(m[1]), Number(m[2]), m[3]!.toLowerCase()) : null)),
  where(/^(\d{1,2}):(\d{2})$/, (m, w) => (isTime(m) ? clock(Number(m[1]), Number(m[2]), "", /^[ap]\.?m\b/i.test(w.after)) : null)),
  where(/^(\d{1,2})([ap])\.?m\.?$/i, (m) => clock(Number(m[1]), 0, m[2]!.toLowerCase())),
  where(/^(\d{4})-(\d\d)-(\d\d)$/, (m) => (MONTHS[Number(m[2]) - 1] ? `${MONTHS[Number(m[2]) - 1]!} ${ordinal(Number(m[3]))}, ${year(Number(m[1]))}` : null)),
];
const isTime = (m: RegExpExecArray) => Number(m[1]) < 25 && Number(m[2]) < 60;

const AMOUNTS: Rule[] = [
  // from one to another, but not a telephone number
  where(new RegExp(`^([$£€]?)(${AMOUNT})[-–—]([$£€]?)(${AMOUNT})(.*)$`), (m, w) => (/^\d{3}-\d{4}/.test(w.word) ? null : `${m[1]}${m[2]} to ${m[3] || m[1]}${m[4]}${m[5]}`)),
  where(new RegExp(`^(${AMOUNT})([kKM])$`), (m) => m[1] + (m[2]!.toLowerCase() === "k" ? " thousand" : " million")),
  where(new RegExp(`^([$£€])(${AMOUNT})([kKmM]|bn)$`), (m) => `${m[2]} ${{ k: "thousand", m: "million", bn: "billion" }[m[3]!.toLowerCase()]!} ${some(m[1]!)}`),
  // "$3 million" is three million dollars: the sign waits for the word after it
  where(new RegExp(`^([$£€])(${AMOUNT})$`), (m, w) => (BIG.test(w.after) ? m[2]! : null)),
  where(/^(million|billion|thousand)$/i, (m, w) => {
    const sign = /^[("“]*([$£€])\d/.exec(w.before);
    return sign && `${m[1]} ${some(sign[1]!)}`;
  }),
  // "20 €" and "20€" are twenty euros
  where(new RegExp(`^(${AMOUNT})([$£€])$`), (m) => m[2]! + m[1]!),
  where(new RegExp(`^${AMOUNT}$`), (m, w) => (/^[$£€]\W*$/.test(w.after) ? /[$£€]/.exec(w.after)![0] + m[0] : null)),
  where(/^[$£€]$/, (_, w) => (/\d$/.test(w.before) ? "" : null)),
];

const MEASURES: Rule[] = [
  where(new RegExp(`^(-?${AMOUNT})(\\p{L}{1,4}²?|°\\p{L}?)$`, "u"), (m) => {
    const unit = UNITS.get(m[2]!.toLowerCase());
    return unit ? `${m[1]} ${units(m[1]!, unit)}` : null;
  }),
  (w) => {
    const unit = UNITS.get(w.small);
    const counted = /(\d|million|billion|thousand)$/i.test(w.before) && (w.small.length > 1 || /^[mgl]$/.test(w.word));
    return unit && counted ? units(w.before, unit) : null;
  },
  (w) => {
    const month = /^[A-Z]/.test(w.word) && MONTH.get(w.small.replace(/\.$/, ""));
    return month && (/^\d/.test(w.after) || /\d(st|nd|rd|th)?$/.test(w.before)) ? month : null;
  },
];

const SIGNS: Rule[] = [
  where(/^\d+\/\d+$/, (m) => m[0].replace("/", " out of ")),
  where(/\p{L}\/\p{L}/u, (_, w) => w.word.replaceAll("/", " ")),
  where(/^[-–]\d/, (_, w) => "minus " + w.word.slice(1)),
];

const ADDRESSES: Rule[] = [
  where(/^(https?:\/\/|www\.)/i, (_, w) => w.word.replace(/^(https?:\/\/)?(www\.)?/i, "").split("/")[0]!.replace(/\./g, " dot ")),
  where(/^\S+@\S+\.\S+$/, (m) => m[0].replace(/@/g, " at ").replace(/\./g, " dot ")),
];

const RULES: Rule[] = [...ADDRESSES, ...TIMES, ...AMOUNTS, ...MEASURES, ...SIGNS];

/** One written word: the words to say. */
function speak(written: string, before: string, after: string): string {
  const [, open = "", word = written, close = ""] = /^([("“‘'[]*)(.*?)([)\]"”’',;:!?…]*\.{0,3}[)"”’']*)$/su.exec(written) ?? [];
  const small = word.toLowerCase();
  if (/^st\.?$/i.test(word) && (close + word).includes(".") && /^\p{Lu}/u.test(after)) return open + "Saint";
  const short = close && SHORT.get(small + close.toLowerCase());
  if (short) return open + short;
  if (SHORT.has(small)) return open + SHORT.get(small)! + close;
  const w = { word, small, before, after };
  for (const rule of RULES) {
    const said = rule(w);
    if (said !== null && said !== undefined) return open + said + close;
  }
  if (/^[-–—]+$/.test(word)) return "—";
  if (/^[*_#|\\^{}[\]<>]+$/.test(word)) return "";
  return written;
}

export interface Said {
  /** The written words, and the text to say. */
  written: string[];
  said: string;
  /** For each letter that is said, the written word it belongs to. */
  from: number[];
}

export function throughTheDoor(text: string): Said {
  const written = text.split(/\s+/).filter(Boolean);
  const from: number[] = [];
  let said = "";
  written.forEach((word, i) => {
    const words = speak(word, written[i - 1] ?? "", written[i + 1] ?? "")
      .replace(/\.\.\.+/g, "…")
      .replace(/\s+/g, " ")
      .trim();
    if (!words) return;
    const more = (said ? " " : "") + words;
    for (let k = 0; k < more.length; k++) from.push(i);
    said += more;
  });
  return { written, said, from };
}
