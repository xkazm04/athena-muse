// Is "record" a verb or a noun here? It is said differently. A small table (public/meeting/words/kinds.bin),
// learned from spaCy's marks, votes with a few signs of the word itself and of its neighbours.

import type { Kind, Token } from "./tokens";

const KINDS = "X NN NNP JJ RB VB VBD VBN VBP VBZ VBG MD DT IN TO PRP PRP$ CD CC W UH RP EX POS".split(" ");
const NOUN = 1;

/** The row of a sign in the table: 65536 rows, one vote per kind in each. */
function row(sign: string): number {
  let x = 2166136261;
  for (let i = 0; i < sign.length; i++) {
    const c = sign.charCodeAt(i);
    x = Math.imul(x ^ (c & 255), 16777619);
    if (c > 255) x = Math.imul(x ^ (c >> 8), 16777619);
  }
  x >>>= 0;
  return (x ^ (x >>> 16)) & 65535;
}

/** Digits, capitals and a hyphen in it. */
function shape(word: string): string {
  const first = word.slice(0, 1);
  const upper = (s: string) => s.toUpperCase() === s && s.toLowerCase() !== s;
  const letters = word.length > 1 && upper(word) ? "U" : upper(first) ? "u" : "l";
  return (/\p{Nd}/u.test(word) ? "d" : "") + letters + (word.includes("-") ? "-" : "");
}

/** Gives every word of a sentence its kind. */
export function markKinds(sentence: Token[], table: Int8Array): Token[] {
  const words = ["<<", "<", ...sentence.map((t) => t.text.toLowerCase()), ">", ">>"];
  const votes = new Int32Array(KINDS.length);
  let last = "<";
  let beforeLast = "<";
  sentence.forEach((token, i) => {
    if (token.kind === null) token.kind = /^[-+]?\d[\d.,]*$/.test(token.text) ? "CD" : elect(token, i);
    beforeLast = last;
    last = KINDS.includes(token.kind) ? token.kind : "X";
  });
  return sentence;

  function elect(token: Token, i: number): string {
    const [b, a, w, c, d] = words.slice(i, i + 5) as [string, string, string, string, string];
    const signs = [
      "0" + w,
      "1" + w.slice(-3),
      "2" + w.slice(-2),
      "3" + w.slice(0, 3),
      "4" + shape(token.text) + (a === "<" ? "f" : ""),
      "5" + a,
      "6" + b,
      "7" + c,
      "8" + d,
      `9${a} ${w}`,
      `a${w} ${c}`,
      "b" + c.slice(-3),
      "c" + a.slice(-3),
      `d${b} ${a}`,
      `e${c} ${d}`,
      "f",
      "g" + last,
      `h${beforeLast} ${last}`,
      `i${last} ${w}`,
      `j${last} ${c}`,
      `k${last} ${w.slice(-3)}`,
    ];
    votes.fill(0);
    for (const sign of signs) {
      const from = row(sign) * KINDS.length;
      for (let k = 0; k < votes.length; k++) votes[k]! += table[from + k]!;
    }
    let best = 1;
    for (let k = 1; k < votes.length; k++) if (votes[k]! > votes[best]!) best = k;
    return best === NOUN && /^(i|we|you|they)$/.test(a) ? "VBP" : KINDS[best]!; // "you record it"
  }
}

/** The larger family a kind belongs to; the dictionary sometimes knows only that. */
export function family(kind: Kind): Kind {
  if (kind?.startsWith("VB")) return "VERB";
  if (kind?.startsWith("NN")) return "NOUN";
  if (kind?.startsWith("RB")) return "ADV";
  if (kind?.startsWith("JJ")) return "ADJ";
  return kind;
}
