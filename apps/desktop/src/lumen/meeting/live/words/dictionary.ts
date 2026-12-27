// The dictionary and its rules: how a word sounds in its sentence. A port of misaki's English rules (Apache-2.0)
// with its two lists of words, the careful one and the large one (public/meeting/words/us.bin and gb.bin).

import { family } from "./kinds";
import { MONEY, readOut } from "./numbers";
import { MAIN, SIDE, type Sounds, stress } from "./sounds";
import type { Kind } from "./tokens";

/** How a word sounds. For some it depends on the kind of word ("record"), or on nothing coming after it ("None"). */
type Entry = string | Readonly<Record<string, Sounds>>;

/** What comes after a word: a vowel or not (null: nothing, or a pause), and whether it is the word "to". */
export interface Next {
  vowel: boolean | null;
  to: boolean;
}

/** A word to look up. */
export interface Word {
  text: string;
  kind: Kind;
  /** It stands alone or first in what hangs together. */
  first: boolean;
  /** "$" and such, when this is the amount. */
  money: string | null;
}

const SIGNS = new Map([
  ["%", "percent"],
  ["&", "and"],
  ["+", "plus"],
  ["@", "at"],
]);
/** Her own world, in both accents. */
const OWN = {
  us: { Athena: "əθˈinə", ChatGPT: "ʧˌæt ʤˌi pˌi tˈi", OpenAI: "ˌOpən ˌAˈI", Claude: "klˈɔd", Anthropic: "ænθɹˈɑpɪk" },
  gb: { Athena: "əθˈiːnə", ChatGPT: "ʧˌat ʤˌi pˌi tˈi", OpenAI: "ˌQpᵊn ˌAˈI", Claude: "klˈɔːd", Anthropic: "anθɹˈɒpɪk" },
};
/** After these an American t becomes soft: "waiting". */
const SOFTENS = "AIOWYiuæɑəɛɪɹʊʌ";
const NUMBER_ENDINGS = ["ing", "'d", "ed", "'s", "st", "nd", "rd", "th", "s"];
const ORDINALS = ["st", "nd", "rd", "th"];

const small = (s: string) => s.toLowerCase();
const large = (s: string) => s.toUpperCase();
const capital = (s: string) => large(s.slice(0, 1)) + small(s.slice(1));
const onlyLetters = (s: string) => /^\p{L}+$/u.test(s);
const usual = (e: Entry | undefined): Sounds => (typeof e === "object" ? (e.DEFAULT ?? null) : (e ?? null));

function find(list: ReadonlyMap<string, Entry>, word: string): Entry | undefined {
  const entry = list.get(word);
  if (entry !== undefined || word.length < 2) return entry;
  if (word !== small(word)) return word === capital(word) ? list.get(small(word)) : undefined;
  return list.get(capital(word));
}

export class Dictionary {
  private readonly careful = new Map<string, Entry>();
  private readonly big = new Map<string, Entry>();

  /** One word on a line, its sounds after a tab, or several with the kind they belong to. An empty line stands between the lists. */
  constructor(
    text: string,
    readonly british: boolean,
  ) {
    let list = this.careful;
    for (const line of text.split("\n")) {
      if (!line) {
        list = this.big;
        continue;
      }
      const [word = "", ...ways] = line.split("\t");
      const many = ways.some((way) => way.includes("="));
      list.set(word, many ? Object.fromEntries(ways.map((way) => way.split("=")).map(([kind = "", ps]) => [kind, ps || null])) : ways.join("\t"));
    }
    for (const [word, ps] of Object.entries(OWN[british ? "gb" : "us"])) this.careful.set(word, ps);
  }

  /** From now on this word sounds like this: a person's name, for example. */
  set(word: string, sounds: string) {
    this.careful.set(word, sounds);
  }

  /** Somebody has listened to how this word is written down. */
  checked(word: string): boolean {
    return find(this.careful, word) !== undefined;
  }

  /** How a word sounds here; null when the dictionary does not know it. */
  say(word: Word, next: Next): Sounds {
    const text = word.text.replace(/[‘’]/g, "'").normalize("NFKC");
    const how = text === small(text) ? null : text === large(text) ? 2 : 0.5;
    const sounds = this.word(text, word.kind ?? "", how, next);
    if (sounds !== null) return word.money ? `${sounds} ${this.plural(this.look(MONEY[word.money]![0], null, null, null))}` : sounds;
    if (!/\d/.test(text)) return null;
    const ending = NUMBER_ENDINGS.find((e) => text.endsWith(e)) ?? "";
    const digits = text.slice(0, text.length - ending.length);
    return /^[\d,.]*$/.test(word.first ? digits.replace(/^-/, "") : digits) ? this.number(text, word) : null;
  }

  /** The plural, and "'s": s after "cat", z after "dog", a syllable of its own after "house". */
  plural(ps: Sounds): Sounds {
    if (!ps) return null;
    const end = ps.slice(-1);
    if ("ptkfθ".includes(end)) return ps + "s";
    return ps + ("szʃʒʧʤ".includes(end) ? (this.british ? "ɪ" : "ᵻ") : "") + "z";
  }

  // ---------- one word

  private word(w: string, kind: string, how: number | null, next: Next): Sounds {
    const special = this.special(w, kind, how, next);
    if (special !== null) return special;
    if (this.shouted(w, kind, how, next)) w = small(w);
    if (this.known(w)) return this.look(w, kind, how, next);
    if (w.endsWith("s'") && this.known(w.slice(0, -2) + "'s")) return this.look(w.slice(0, -2) + "'s", kind, how, next);
    if (w.endsWith("'") && this.known(w.slice(0, -1))) return this.look(w.slice(0, -1), kind, how, next);
    return this.withS(w, kind, how, next) || this.withEd(w, kind, how, next) || this.withIng(w, kind, how ?? 0.5, next) || null;
  }

  /** "HELLO" or "Hello" where only "hello" is in the dictionary. */
  private shouted(w: string, kind: string, how: number | null, next: Next): boolean {
    const l = small(w);
    if (w.length < 2 || w === l || !onlyLetters(w.replaceAll("'", "")) || (kind === "NNP" && w.length < 8)) return false;
    if (this.listed(w) || (w !== large(w) && w.slice(1) !== small(w.slice(1)))) return false;
    return this.listed(l) || !!(this.withS(l, kind, how, next) || this.withEd(l, kind, how, next) || this.withIng(l, kind, how, next));
  }

  /** The little words that sound different from sentence to sentence. */
  private special(word: string, kind: string, how: number | null, next: Next): Sounds {
    const sign = SIGNS.get(word);
    if (sign) return this.look(sign, null, null, next);
    if (word.replace(/^\.+|\.+$/g, "").includes(".") && onlyLetters(word.replaceAll(".", "")) && word.split(".").every((x) => x.length < 3)) return this.spell(word);
    const noun = kind.startsWith("NN");
    const l = small(word);
    /** Written small or with a capital; in capitals it may be something else ("IN" for Indiana). */
    const usually = word === l || word === capital(word);
    if (l === "a") return kind === "DT" ? "ɐ" : "ˈA";
    if (l === "am") return noun ? this.spell(word) : next.vowel === null || word !== l || (how ?? 0) > 0 ? usual(find(this.careful, "am")) : "ɐm";
    if (l === "an") return word === "AN" && noun ? this.spell(word) : "ɐn";
    if (word === "I" && kind === "PRP") return SIDE + "I";
    if (l === "by" && family(kind) === "ADV") return "bˈI";
    if (l === "to" && (usually || kind === "TO" || kind === "IN")) return next.vowel === null ? usual(find(this.careful, "to")) : next.vowel ? "tʊ" : "tə";
    if (l === "in" && (usually || kind !== "NNP")) return (next.vowel === null || kind !== "IN" ? MAIN : "") + "ɪn";
    if (l === "the" && (usually || kind === "DT")) return next.vowel ? "ði" : "ðə";
    if (kind === "IN" && /^vs\.?$/.test(l)) return this.look("versus", null, null, next);
    if (l === "used") {
      const used = find(this.careful, "used"); // "I used to" and "I used it"
      return (kind === "VBD" || kind === "JJ") && next.to && typeof used === "object" ? (used.VBD ?? null) : usual(used);
    }
    return null;
  }

  private listed(word: string): boolean {
    return find(this.careful, word) !== undefined || find(this.big, word) !== undefined;
  }

  /** It is in the lists, or it can be spelled out. */
  private known(word: string): boolean {
    if (this.listed(word) || SIGNS.has(word)) return true;
    if (!/^[A-Za-z]+$/.test(word)) return false;
    return word.length === 1 || (word === large(word) && this.checked(small(word))) || word.slice(1) === large(word.slice(1));
  }

  private look(word: string, kind: Kind, how: number | null, next: Next | null): Sounds {
    let name = false;
    if (word === large(word) && !this.checked(word)) {
      word = small(word);
      name = kind === "NNP";
    }
    const entry = find(this.careful, word) ?? (name ? undefined : find(this.big, word));
    let sounds: Sounds;
    if (typeof entry === "object") {
      const known = (k: Kind) => k !== null && k in entry;
      const right = next?.vowel === null && known("None") ? "None" : known(kind) ? kind : family(kind);
      sounds = (known(right) ? entry[right!] : entry.DEFAULT) ?? null;
    } else sounds = entry ?? null;
    if (sounds === null || (name && !sounds.includes(MAIN))) return this.spell(word) ?? stress(sounds, how);
    return stress(sounds, how);
  }

  /** Letter by letter, the last one the strongest: "PDF". */
  private spell(word: string): Sounds {
    const letters = [...word].filter((c) => /\p{L}/u.test(c)).map((c) => usual(find(this.careful, large(c))));
    if (letters.includes(null)) return null;
    const ps = stress(letters.join(""), 0);
    const last = ps.lastIndexOf(SIDE);
    return last < 0 ? ps : ps.slice(0, last) + MAIN + ps.slice(last + 1);
  }

  // ---------- endings

  private withS(w: string, kind: Kind, how: number | null, next: Next | null): Sounds {
    if (w.length < 3 || !w.endsWith("s")) return null;
    const es = w.endsWith("'s") || (w.length > 4 && w.endsWith("es") && !w.endsWith("ies"));
    if (!w.endsWith("ss") && this.known(w.slice(0, -1))) return this.plural(this.look(w.slice(0, -1), kind, how, next));
    if (es && this.known(w.slice(0, -2))) return this.plural(this.look(w.slice(0, -2), kind, how, next));
    const y = w.slice(0, -3) + "y";
    return w.length > 4 && w.endsWith("ies") && this.known(y) ? this.plural(this.look(y, kind, how, next)) : null;
  }

  private withEd(w: string, kind: Kind, how: number | null, next: Next | null): Sounds {
    if (w.length < 4 || !w.endsWith("d")) return null;
    if (!w.endsWith("dd") && this.known(w.slice(0, -1))) return this.past(this.look(w.slice(0, -1), kind, how, next));
    const ed = w.length > 4 && w.endsWith("ed") && !w.endsWith("eed");
    return ed && this.known(w.slice(0, -2)) ? this.past(this.look(w.slice(0, -2), kind, how, next)) : null;
  }

  private withIng(w: string, kind: Kind, how: number | null, next: Next | null): Sounds {
    if (w.length < 5 || !w.endsWith("ing")) return null;
    const stem = w.slice(0, -3);
    const doubled = /([bcdgklmnprstvxz])\1ing$|cking$/.test(w); // "running"
    if (w.length > 5 && this.known(stem)) return this.going(this.look(stem, kind, how, next));
    if (this.known(stem + "e")) return this.going(this.look(stem + "e", kind, how, next));
    return w.length > 5 && doubled && this.known(stem.slice(0, -1)) ? this.going(this.look(stem.slice(0, -1), kind, how, next)) : null;
  }

  private past(ps: Sounds): Sounds {
    if (!ps) return null;
    const end = ps.slice(-1);
    if ("pkfθʃsʧ".includes(end)) return ps + "t";
    if (end === "d") return ps + (this.british ? "ɪ" : "ᵻ") + "d";
    if (end !== "t") return ps + "d";
    if (this.british || ps.length < 2) return ps + "ɪd";
    return this.softens(ps) ? ps.slice(0, -1) + "ɾᵻd" : ps + "ᵻd";
  }

  private going(ps: Sounds): Sounds {
    if (!ps || (this.british && "əː".includes(ps.slice(-1)))) return null;
    return !this.british && ps.length > 1 && ps.endsWith("t") && this.softens(ps) ? ps.slice(0, -1) + "ɾɪŋ" : ps + "ɪŋ";
  }

  private softens(ps: string): boolean {
    return SOFTENS.includes(ps.slice(-2, -1));
  }

  // ---------- numbers

  private number(text: string, { money, first }: Word): Sounds {
    const ending = /[a-z']+$/.exec(text)?.[0] ?? "";
    const number = ending ? text.slice(0, -ending.length) : text;
    const words = readOut(number, { ordinal: ORDINALS.includes(ending), money: (money && MONEY[money]) || null, first });
    if (!words.length) return null;
    const sounds = words
      .map(({ word, many }) => {
        const ps = this.look(word, null, word === "point" || word === "O" ? -2 : null, null);
        return many ? this.plural(ps) : ps;
      })
      .join(" ");
    if (ending === "s" || ending === "'s") return this.plural(sounds);
    if (ending === "ed" || ending === "'d") return this.past(sounds);
    return ending === "ing" ? this.going(sounds) : sounds;
  }
}
