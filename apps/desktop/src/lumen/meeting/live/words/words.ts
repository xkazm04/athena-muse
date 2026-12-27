// How a text sounds: written words become the sounds Kokoro was trained on, and every sound still knows the
// written word it belongs to. The same sounds serve to compare names (../names.ts).
//
// The way: the door (door.ts) turns numbers and signs into words, tokens.ts cuts the sentence, kinds.ts tells a
// verb from a noun, dictionary.ts knows most words, and czech.ts and letters.ts say the others.

import type { BookFiles } from "../messages";
import { czech, isCzechName, looksCzech } from "./czech";
import { Dictionary, type Next, type Word } from "./dictionary";
import { clean, throughTheDoor } from "./door";
import { markKinds } from "./kinds";
import { Letters } from "./letters";
import { MONEY } from "./numbers";
import { CONSONANTS, MAIN, type Sounds, stress, VOWELS, weight } from "./sounds";
import { type Kind, type Token, tokens } from "./tokens";

/** What a text sounds like. */
export interface Spoken {
  sounds: string;
  /** The written words, and where in `sounds` each of them begins and ends (both 0: it is not said). */
  words: string[];
  spans: [from: number, to: number][];
}

/** A piece of a token: "PowerPoint" has two. */
interface Part extends Word {
  /** Where it begins in the text that is said. */
  at: number;
  /** A space follows. */
  space: boolean;
  /** Null: not known yet. */
  sounds: Sounds;
  /** A small gap before it, as in "5pm". */
  gap: boolean;
}

/** "PowerPoint", "iPhone", "covid-19", "Peter's": where a token has pieces that are said one after the other. */
const PIECES =
  /^['‘’]+|\p{Lu}(?=\p{Lu}\p{Ll})|(?:^-)?(?:\d?[,.]?\d)+|[-_]+|['‘’]{2,}|\p{L}*?(?:['‘’]\p{L})*?\p{Ll}(?=\p{Lu})|\p{L}+(?:['‘’]\p{L})*|[^-_\p{L}'‘’\d]|['‘’]+$/gu;
/** Marks Kokoro knows: it pauses for them, or lifts its voice. */
const MARKS: ReadonlySet<string> = new Set(';:,.!?—…"“”');
const PAUSES: ReadonlySet<string> = new Set(";:,.!?—…");
const SILENT: ReadonlySet<string> = new Set("',-._‘’/");
const MARK_SOUNDS: Readonly<Record<string, string>> = { "-LRB-": "(", "-RRB-": ")", "``": "“", "''": "”" };
const MARK_KINDS: ReadonlySet<Kind> = new Set([".", ",", "-LRB-", "-RRB-", "``", "''", ":", "$"]);

/** Names from elsewhere that neither the dictionary nor their letters would say right. */
const NAMES = new Map(
  Object.entries({
    siobhan: "ʃəvˈɔn",
    niamh: "nˈiv",
    aoife: "ˈifə",
    saoirse: "sˈɜɹʃə",
    caoimhe: "kˈivə",
    eoin: "ˈOɪn",
    joaquin: "wɑkˈin",
    nguyen: "wˈɪn",
    xuan: "swˈɑn",
    øystein: "ˈYstAn",
    søren: "sˈɜɹən",
    bjørn: "bjˈɔɹn",
    björn: "bjˈɔɹn",
    jürgen: "jˈʊɹɡən",
    jörg: "jˈɜɹk",
    wojciech: "vˈYʧɛk",
    łukasz: "wˈukɑʃ",
    lukasz: "wˈukɑʃ",
    agnieszka: "ɑɡnjˈɛʃkə",
    małgorzata: "mˌɑwɡɔʒˈɑtə",
    jiri: "jˈɪɹʒi",
    kazimierz: "kɑzˈimjɛʃ",
    kasia: "kˈɑʃə",
    zsofia: "ʒˈOfiə",
    anais: "ˌænəˈis",
    thijs: "tˈIs",
    sjoerd: "ʃˈʊɹt",
  }),
);

const unzip = (file: ArrayBuffer) => new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).text();

export class Words {
  /** The person's computer speaks Czech or Slovak: an unknown word with a capital is a name from there. */
  private home = false;

  constructor(
    private readonly dictionary: Dictionary,
    private readonly kinds: Int8Array,
    private readonly letters: Letters,
  ) {}

  static async open(accent: "us" | "gb", files: BookFiles): Promise<Words> {
    const dictionary = new Dictionary(await unzip(files.words), accent === "gb");
    return new Words(dictionary, new Int8Array(files.kinds), new Letters(files.letters));
  }

  /** A name that will be said. Where the person speaks Czech or Slovak it sounds as it does there. */
  name(word: string, home: boolean) {
    this.home = home;
    if (!home || !/^\p{Lu}/u.test(word)) return;
    const sounds = czech(word);
    if (sounds && (!this.dictionary.checked(word) || /[^a-z]/i.test(word) || isCzechName(word))) this.dictionary.set(word, sounds);
  }

  say(text: string): Spoken {
    const { written, said, from } = throughTheDoor(clean(text));
    const groups = together(markKinds(tokens(said), this.kinds));
    this.pronounce(groups);
    return this.join(groups.flat(), written, from, /[-–—]$/.test(text.trim()));
  }

  // ---------- from the last word to the first, because "the" depends on what follows

  private pronounce(groups: Part[][]) {
    let next: Next = { vowel: null, to: false };
    const passed = (sounds: Sounds, { text, kind }: Word) => {
      const first = [...(sounds ?? "")].find((c) => VOWELS.has(c) || CONSONANTS.has(c) || PAUSES.has(c));
      const vowel = first === undefined ? next.vowel : PAUSES.has(first) ? null : VOWELS.has(first);
      next = { vowel, to: text === "to" || text === "To" || (text === "TO" && (kind === "TO" || kind === "IN")) };
    };
    for (const group of [...groups].reverse()) {
      if (group.length === 1) {
        const [part] = group as [Part];
        part.sounds ??= this.dictionary.say(part, next) ?? this.unknown(part.text);
        passed(part.sounds, part);
      } else {
        this.longest(group, () => next, passed);
        balance(group);
      }
    }
  }

  /** The longest pieces of a compound the dictionary knows, from its end to its beginning. */
  private longest(group: Part[], next: () => Next, passed: (sounds: Sounds, word: Word) => void) {
    let from = 0;
    let to = group.length;
    while (from < to) {
      const word = asOne(group.slice(from, to));
      const sounds = this.dictionary.say(word, next());
      if (sounds !== null) {
        group.slice(from, to).forEach((part, i) => (part.sounds = i ? "" : sounds));
        passed(sounds, word);
        to = from;
        from = 0;
      } else if (from + 1 < to) from++;
      else {
        const part = group[--to]!;
        part.sounds = this.unknown(part.text);
        if (part.sounds) {
          const after = group[to + 1];
          if (after?.text === "'s" && after.sounds) {
            part.sounds = this.dictionary.plural(part.sounds);
            after.sounds = "";
          }
          passed(part.sounds, part);
        }
        from = 0;
      }
    }
  }

  /** A word that is in no dictionary. */
  private unknown(text: string): string {
    const w = text.toLowerCase().normalize("NFC");
    if (!/\p{L}/u.test(w)) return "";
    const name = NAMES.get(w);
    if (name) return name;
    const asWritten = looksCzech(w) || /[áéíóú]/.test(w) || (this.home && /^\p{Lu}/u.test(text));
    return (asWritten ? czech(w) : null) ?? this.letters.say(text, this.dictionary.british) ?? "";
  }

  // ---------- all together

  private join(parts: Part[], words: string[], from: number[], cutOff: boolean): Spoken {
    let sounds = "";
    const spans = words.map((): [number, number] => [0, 0]);
    const space = () => {
      if (sounds && !/\s$/.test(sounds)) sounds += " ";
    };
    for (const part of parts) {
      if (part.sounds) {
        if (part.gap) space();
        const begin = sounds.length;
        sounds += part.sounds.replaceAll("ɾ", "T").replaceAll("ʔ", "t"); // the letters Kokoro has for them
        const span = spans[from[part.at] ?? -1];
        if (span) {
          if (!span[1]) span[0] = begin;
          span[1] = sounds.length;
        }
      }
      if (part.space) space();
    }
    sounds = sounds.trimEnd();
    if (sounds && !/[.!?,;:—…”")]$/.test(sounds)) sounds += cutOff ? "—" : ".";
    return { sounds, words, spans };
  }
}

/** Cuts the tokens into parts, and puts those together that have no space between them. */
function together(sentence: Token[]): Part[][] {
  const groups: Part[][] = [];
  let open: Part[] | null = null;
  /** A sign of money waits for its amount. */
  let money: string | null = null;
  sentence.forEach((token, i) => {
    const pieces = [...token.text.matchAll(PIECES)];
    const parts = (pieces.length ? pieces : [null]).map(
      (m): Part => ({ text: m?.[0] ?? token.text, kind: token.kind, at: token.at + (m?.index ?? 0), space: false, first: true, sounds: m ? null : "", money: null, gap: false }),
    );
    parts.at(-1)!.space = token.space;
    parts.forEach((part, j) => {
      const sign = markSounds(part);
      let alone = part.sounds !== null || sign !== null;
      if (part.kind === "$" && MONEY[part.text]) money = part.text;
      else if (sign === null && money !== null) {
        const last = j === parts.length - 1 && sentence[i + 1]?.kind !== "CD";
        if (part.kind !== "CD") money = null;
        else if (last) part.money = money;
      } else if (part.text === "2" && /\p{L}$/u.test(parts[j - 1]?.text ?? "") && /^\p{L}/u.test(parts[j + 1]?.text ?? "")) {
        part.text = "to"; // "b2b"
        alone = true;
      }
      part.sounds ??= sign;
      if (alone) {
        groups.push([part]);
        open = null;
      } else if (open) {
        part.first = false;
        open.push(part);
        if (part.space) open = null;
      } else {
        const group = [part];
        groups.push(group);
        if (!part.space) open = group;
      }
    });
  });
  return groups;
}

/** What a mark sounds like; null when it is a word. */
function markSounds({ text, kind }: Part): Sounds {
  if (kind === "$" && MONEY[text]) return "";
  if (kind === ":" && (text === "-" || text === "–")) return "—";
  if (!MARK_KINDS.has(kind) || /^[a-z]+$/i.test(text)) return null;
  return MARK_SOUNDS[kind!] ?? [...text].filter((c) => MARKS.has(c)).join("");
}

/** Several parts as one word, of the kind of its weightiest part. */
function asOne(parts: Part[]): Word {
  let kind: Kind = null;
  let most = -1;
  for (const part of parts) {
    const size = [...part.text].reduce((n, c) => n + (c === c.toLowerCase() ? 1 : 2), 0);
    if (size > most) [most, kind] = [size, part.kind];
  }
  const money = parts.flatMap((p) => p.money ?? []).sort().at(-1) ?? null;
  return { text: parts.map((p) => p.text).join(""), kind, first: parts[0]!.first, money };
}

/** In a compound only half of the parts keep their strong stress: "blackbird", not "black bird". */
function balance(group: Part[]) {
  const text = group.map((p) => p.text).join("");
  const sorts = new Set([...text].filter((c) => !SILENT.has(c)).map((c) => (/\p{L}/u.test(c) ? "letter" : /\d/.test(c) ? "digit" : "sign")));
  if (text.includes("/") || sorts.size > 1) {
    group.slice(1).forEach((part) => (part.gap = true)); // these are said apart
    return;
  }
  const said = group.filter((p) => p.sounds);
  const lighter = (part: Part) => (part.sounds = stress(part.sounds, -0.5));
  if (said.length === 2 && said[0]!.text.length === 1) return void lighter(said[1]!);
  const strong = (p: Part) => (p.sounds!.includes(MAIN) ? 1 : 0);
  if (said.length < 2 || said.reduce((n, p) => n + strong(p), 0) <= (said.length + 1) >> 1) return;
  const order = [...said].sort((a, b) => strong(a) - strong(b) || weight(a.sounds!) - weight(b.sounds!));
  order.slice(0, said.length >> 1).forEach(lighter);
}
