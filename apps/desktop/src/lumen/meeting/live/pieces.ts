// The pieces of words the scribe writes with (Moonshine's own list, public/meeting/pieces.json): text into
// pieces, pieces into text, and what to do when a cut-off sound makes it say the same thing over and over.

/** The mark a piece carries where a word begins. */
const SPACE = "▁";

export class Pieces {
  private readonly number = new Map<string, number>();

  constructor(private readonly list: readonly string[]) {
    list.forEach((piece, i) => {
      if (!this.number.has(piece)) this.number.set(piece, i);
    });
  }

  /** The pieces of a text, joined the way the list prefers; -1 for what it cannot write. */
  of(text: string): number[] {
    const parts = [...(SPACE + text.replace(/ /g, SPACE))];
    for (;;) {
      let best = Infinity;
      let at = -1;
      for (let i = 0; i < parts.length - 1; i++) {
        const rank = this.number.get(parts[i]! + parts[i + 1]!);
        if (rank !== undefined && rank < best) [best, at] = [rank, i];
      }
      if (at < 0) return parts.map((p) => this.number.get(p) ?? -1);
      parts.splice(at, 2, parts[at]! + parts[at + 1]!);
    }
  }

  text(pieces: readonly number[]): string {
    let out = "";
    let bytes: number[] = []; // a letter outside the list is written as its bytes
    const flush = () => {
      if (bytes.length) out += new TextDecoder().decode(Uint8Array.from(bytes));
      bytes = [];
    };
    for (const i of pieces) {
      const piece = this.list[i] ?? "";
      const byte = /^<0x([0-9A-F]{2})>$/.exec(piece);
      if (byte) bytes.push(parseInt(byte[1]!, 16));
      else {
        flush();
        out += piece;
      }
    }
    flush();
    return out.replaceAll(SPACE, " ").replace(/\s+/g, " ").trim();
  }
}

/** It goes round in circles: the last one to four pieces keep coming back. */
export function looping(pieces: readonly number[]): boolean {
  return [1, 2, 3, 4].some((n) => {
    let same = 0;
    for (let i = pieces.length - 1; i >= n && pieces[i] === pieces[i - n]; i--) same++;
    return same >= Math.max(6, n * 3);
  });
}

/** What was written twice in a row stands there once. `soon`: they still speak, so a sound may be cut off. */
export function once(text: string, soon: boolean): string {
  const words = text.split(" ");
  const bare = words.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, ""));
  for (let from = 0; from < words.length; from++)
    for (let k = 1; k <= (words.length - from) >> 1; k++) {
      let end = from + k;
      while (end < words.length && bare[end] === bare[end - k]) end++;
      const length = end - from;
      const repeats = length >= 2 * k && (k >= (soon ? 2 : 4) || length >= 4 * k);
      if (repeats && (end === words.length || k > 2)) return once([...words.slice(0, from + k), ...words.slice(end)].join(" "), soon);
    }
  if (soon && words.length > 3)
    for (let k = 2; k < words.length; k++) {
      const begun = bare.slice(k);
      if (begun.length >= 2 && begun.every((w, i) => w === bare[i])) return words.slice(0, k).join(" ");
    }
  return text;
}
