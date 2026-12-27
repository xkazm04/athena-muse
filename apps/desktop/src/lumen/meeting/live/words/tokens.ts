// A sentence in pieces: words, their endings ("n't", "'s") and the marks between them, each with its place in
// the text. The cuts are those of spaCy, as far as the dictionary needs them.

/** What kind of word it is, in the short marks linguists use ("VBD" is a verb in the past). Null: not known yet. */
export type Kind = string | null;

export interface Token {
  text: string;
  /** Where it begins in the text. */
  at: number;
  /** A space follows. */
  space: boolean;
  kind: Kind;
}

const WHOLE = /^(?:(?:\p{L}\.){2,}|(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|etc|a\.m|p\.m)\.)$/u;
const FRONT = /^(?:…|[("“”‘[{<$£€#–—,;:!?*]|'(?!\p{L}{1,5}$))/u;
const BACK = /(?:…|[)\]}"“”’',;:!?%–—*])$/u;
const ENDING = /^(.+?)(n't|'(?:s|ll|re|ve|d|m))$/i;
/** Between the halves of "well-known" or "either/or", between numbers, and at a dash. */
const BETWEEN = /(?<=\p{L})(-|–|—|\/|…)(?=\p{L})|(?<=\d)([-–])(?=\d)|(—|…)/u;

/** The kind of a mark; null when it is a word. */
function markOf(text: string, quoted: boolean): Kind {
  if (/^[.!?]+$/.test(text)) return ".";
  if (text === ",") return ",";
  if (/^[$£€]$/.test(text)) return "$";
  if ("([{".includes(text)) return "-LRB-";
  if (")]}".includes(text)) return "-RRB-";
  if (text === "“" || (text === '"' && !quoted)) return "``";
  if (text === "”" || text === '"') return "''";
  return /^[;:…–—-]+$/.test(text) ? ":" : null;
}

export function tokens(text: string): Token[] {
  const out: Token[] = [];
  let quoted = false;
  const put = (part: string, at: number, inside = false) => {
    if (!part) return;
    const kind = inside && part === "-" ? "HYPH" : markOf(part, quoted);
    if (part === '"') quoted = !quoted;
    out.push({ text: part, at, space: false, kind });
  };
  for (const found of text.matchAll(/\S+/g)) {
    let word = found[0].replace(/[‘’]/g, "'");
    let at = found.index;
    const first = out.length;
    while (word && !WHOLE.test(word)) {
      const front = FRONT.exec(word)?.[0];
      if (!front || word.length <= front.length) break;
      put(front, at);
      at += front.length;
      word = word.slice(front.length);
    }
    const behind: [string, number][] = [];
    while (word.length > 1 && !WHOLE.test(word)) {
      const back = word.endsWith(".") ? "." : BACK.exec(word)?.[0];
      if (!back || (back === "'" && /s'$/i.test(word))) break;
      word = word.slice(0, -back.length);
      behind.unshift([back, at + word.length]);
    }
    for (const part of word.split(BETWEEN)) {
      if (!part) continue;
      const cut = ENDING.exec(part);
      if (cut) {
        put(cut[1]!, at);
        put(cut[2]!, at + cut[1]!.length);
      } else put(part, at, true);
      at += part.length;
    }
    for (const [part, place] of behind) put(part, place);
    if (out.length > first) out.at(-1)!.space = true;
  }
  if (out.length) out.at(-1)!.space = false;
  return out;
}
