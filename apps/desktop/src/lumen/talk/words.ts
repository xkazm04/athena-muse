// What a line of hers is made of: its words, the ones on which something appears, and where its sentences begin.

/** A line's words, and the ones on which something appears: a "^" stands before those. */
export function wordsOf(raw: string): { words: string[]; cues: number[] } {
  const cues: number[] = [];
  const words = raw
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w, i) => {
      if (!w.startsWith("^")) return w;
      cues.push(i);
      return w.slice(1);
    });
  return { words, cues };
}

/** Where the sentence begins in which this word stands. */
export function sentenceAt(words: readonly string[], word: number): number {
  let i = Math.min(word, words.length - 1);
  while (i > 0 && !/[.!?…]["”’)]*$/.test(words[i - 1]!)) i -= 1;
  return Math.max(0, i);
}

/** The words of a text, and which of its sentences each of them stands in. */
export function sentencesOf(words: readonly string[]): number[] {
  let s = 0;
  return words.map((w) => {
    const mine = s;
    if (/[.?!؟]$/.test(w)) s += 1;
    return mine;
  });
}
