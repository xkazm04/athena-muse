// Words that only sound like a name on the page: "Skye" for Sky, "de brett" for the Breath, "fast attina" for First
// Athena. Two spellings are compared by their sounds, and sounds that a bad line or a foreign accent confuses cost
// little. What is found this way is a guess: at the voice and the form it is shown, never kept (choice.ts).

/** What is written with several letters and is one sound here. "T" is the th, "S" the sh, "C" the ch, "N" the ng. */
const SPELLINGS: readonly (readonly [RegExp, string])[] = [
  [/'/g, ""],
  [/tch/g, "C"],
  [/sch|sh/g, "S"],
  [/ch/g, "C"],
  [/ph/g, "f"],
  [/th/g, "T"],
  [/ck|q/g, "k"],
  [/dge|dg/g, "j"],
  [/ght/g, "t"],
  [/gh/g, ""],
  [/^kn/g, "n"],
  [/^wr/g, "r"],
  [/^wh/g, "w"],
  [/x/g, "ks"],
  [/c(?=[eiy])/g, "s"],
  [/c/g, "k"],
  [/([a-z])\1+/g, "$1"],
  [/(?<=[^aeiouy])e$/g, ""],
  [/ng|n(?=k)/g, "N"],
];
/** The vowels in two kinds: light ones (as in ship) and dark ones (as in shop). Everything finer is lost on a bad line. */
const VOWELS: readonly (readonly [RegExp, string])[] = [
  [/[aou][iy]|igh|[eiy]+[aou]?/g, "i"],
  [/[aou]+[ew]?/g, "a"],
];

const heard = new Map<string, string>();
/** The sounds of a word as it is written. */
function soundOf(word: string): string {
  let s = heard.get(word);
  if (s === undefined) {
    s = [...SPELLINGS, ...VOWELS].reduce((t, [from, to]) => t.replace(from, to), word);
    if (heard.size < 2000) heard.set(word, s);
  }
  return s;
}

const CLOSE = new Map<string, number>();
for (const [pair, cost] of Object.entries({
  "sz fv": 0.2,
  "td kg pb vw jC CS ia": 0.3,
  "Tt Td Tf Ts Ss mn nN zT": 0.4,
  "lr kp kt pt fs km gN": 0.6,
}))
  for (const [a, b] of pair.split(" ").map((p) => [p[0]!, p[1]!] as const)) {
    CLOSE.set(a + b, cost);
    CLOSE.set(b + a, cost);
  }

const isVowel = (c: string | undefined): boolean => c === "a" || c === "i";
const swap = (a: string, b: string): number => (a === b ? 0 : (CLOSE.get(a + b) ?? (isVowel(a) !== isVowel(b) ? 1.3 : 1)));
const gone = (c: string): number => (isVowel(c) ? 0.5 : c === "h" ? 0.3 : c === "r" ? 0.6 : 0.9);

/** How far two sounds are apart: 0 the same, 1 nothing in common. */
function apart(a: string, b: string): number {
  let row = [0];
  for (const c of b) row.push(row.at(-1)! + gone(c));
  for (const x of a) {
    const next = [row[0]! + gone(x)];
    for (let j = 0; j < b.length; j++) next.push(Math.min(row[j]! + swap(x, b[j]!), row[j + 1]! + gone(x), next[j]! + gone(b[j]!)));
    row = next;
  }
  return row[b.length]! / Math.max(a.length, b.length, 1);
}

/**
 * Closer than this it may be meant, and nothing else may be nearly as close. A short name has too many ordinary words
 * around it ("bright" is near Breath, "note" near Night), so there it has to be nearly the same. Tried on 27 Dec 2026
 * with 2260 clips of made-up voices and the 5500 most frequent words of this repository's documents.
 */
const NEAR_SHORT = 0.08;
const NEAR_LONG = 0.18;
const LONG = 6;
const ALONE = 0.07;

/** An accent without a th runs the article into the name: "distone", "defrost", "de brett". */
const ARTICLE = /^(?:the|de|di|da|du|to|d)(?=[^aeiouy' ])/;

/**
 * Which of the names was probably meant by these few words, or null. The words are tried together, and once more
 * without an article that melted into them.
 */
export function soundsLike(words: readonly string[], names: readonly { id: string; words: readonly string[] }[]): string | null {
  const glued = words.join("");
  if (!glued || glued.length > 24 || !/^[a-z']+$/.test(glued)) return null;
  const tries = [soundOf(glued), soundOf(glued.replace(ARTICLE, ""))];
  const found = names
    .map(({ id, words: parts }) => ({ id, name: soundOf(parts.join("")) }))
    .filter(({ name }) => name.length > 2)
    .map(({ id, name }) => ({ id, near: name.length < LONG ? NEAR_SHORT : NEAR_LONG, far: Math.min(...tries.map((t) => (t ? apart(t, name) : 1))) }))
    .sort((a, b) => a.far - b.far);
  const [first] = found;
  const other = found.find((f) => f.id !== first?.id);
  return first && first.far <= first.near && (!other || other.far - first.far >= ALONE) ? first.id : null;
}
