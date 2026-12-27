// A word nobody has written down yet: a small network (public/meeting/words/letters.bin) reads its letters and
// says the sounds, as somebody would who sees the word for the first time.

import { hasVowel, MAIN, restress, SIDE } from "./sounds";

/** A table of numbers with so many rows and columns. */
interface Matrix {
  f: Float32Array;
  rows: number;
  columns: number;
}

/** What stands at the beginning of the file: its letters, its sounds, how many sounds one letter can have, and the matrices. */
interface Head {
  L: string;
  P: string;
  S: number;
  t: [name: string, rows: number, columns: number][];
}

const LONGEST = 26;
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** Adds `m` times `x` to `out`. */
function multiply({ f, rows, columns }: Matrix, x: Float32Array, out: Float32Array) {
  for (let i = 0, k = 0; i < rows; i++) {
    let sum = 0;
    for (let j = 0; j < columns; j++) sum += f[k++]! * x[j]!;
    out[i]! += sum;
  }
}

function join(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

export class Letters {
  private readonly head: Head;
  private readonly matrix = new Map<string, Matrix>();
  private readonly place: Map<string, number>;
  private readonly known = new Map<string, string>();

  /** The file: the length of its head, the head, then each matrix with one scale per row and its numbers in 8 bits. */
  constructor(file: ArrayBuffer) {
    const length = new DataView(file).getUint32(0, true);
    this.head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Head;
    this.place = new Map([...this.head.L].map((c, i) => [c, i]));
    let at = 4 + length;
    for (const [name, rows, columns] of this.head.t) {
      const scale = new Float32Array(file.slice(at, at + 4 * rows));
      const small = new Int8Array(file, at + 4 * rows, rows * columns);
      at += 4 * rows + rows * columns;
      this.matrix.set(name, { f: Float32Array.from(small, (q, i) => q * scale[Math.floor(i / columns)]!), rows, columns });
    }
  }

  private get(name: string): Matrix {
    const m = this.matrix.get(name);
    if (!m) throw new Error(`letters.bin has no ${name}`);
    return m;
  }

  /** Null for a word without a letter it can read. */
  say(word: string, british: boolean): string | null {
    const letters = this.readable(word);
    if (!letters) return null;
    const key = letters + (british ? "|" : "");
    const known = this.known.get(key);
    if (known !== undefined) return known;
    let layer = this.around(this.embed(letters, british));
    for (const name of ["g1", "g2"]) {
      const forth = this.pass(layer, name, false);
      const back = this.pass(layer, name, true);
      layer = forth.map((x, i) => join(x, back[i]!));
    }
    const sounds = this.stressed(this.read(layer));
    this.known.set(key, sounds);
    return sounds;
  }

  /** The letters it knows; a strange one gives way to its plain form. */
  private readable(word: string): string {
    return word
      .toLowerCase()
      .normalize("NFC")
      .replace(/[‘’]/g, "'")
      .split("")
      .map((c) => (this.place.has(c) ? c : c.normalize("NFD")[0]!))
      .filter((c) => this.place.has(c) && c !== " ")
      .join("")
      .slice(0, LONGEST);
  }

  /** Each letter as a row of numbers, with the accent added. */
  private embed(letters: string, british: boolean): Float32Array[] {
    const letter = this.get("emb");
    const accent = this.get("lang");
    const width = letter.columns;
    return [...letters].map((c) => {
      const from = this.place.get(c)! * width;
      return Float32Array.from({ length: width }, (_, k) => letter.f[from + k]! + accent.f[(british ? width : 0) + k]!);
    });
  }

  /** Each letter with the two before and the two after it. */
  private around(rows: Float32Array[]): Float32Array[] {
    const width = rows[0]!.length;
    return rows.map((_, i) => {
      const five = new Float32Array(width * 5);
      for (let k = 0; k < 5; k++) five.set(rows[i + k - 2] ?? new Float32Array(width), k * width);
      const out = Float32Array.from(this.get("convb").f);
      multiply(this.get("conv"), five, out);
      return out.map((v) => Math.max(0, v));
    });
  }

  /** One way through the word with a memory (a gated recurrent unit), from its front or from its end. */
  private pass(rows: Float32Array[], name: string, back: boolean): Float32Array[] {
    const way = back ? "_b" : "";
    const input = this.get(`${name}.ih${way}`);
    const kept = this.get(`${name}.hh${way}`);
    const size = kept.columns;
    const out = new Array<Float32Array>(rows.length);
    let memory = new Float32Array(size);
    for (let step = 0; step < rows.length; step++) {
      const i = back ? rows.length - 1 - step : step;
      const a = Float32Array.from(this.get(`${name}.bi${way}`).f);
      const b = Float32Array.from(this.get(`${name}.bh${way}`).f);
      multiply(input, rows[i]!, a);
      multiply(kept, memory, b);
      const next = new Float32Array(size);
      for (let k = 0; k < size; k++) {
        const reset = sigmoid(a[k]! + b[k]!);
        const update = sigmoid(a[size + k]! + b[size + k]!);
        const fresh = Math.tanh(a[2 * size + k]! + reset * b[2 * size + k]!);
        next[k] = (1 - update) * fresh + update * memory[k]!;
      }
      out[i] = memory = next;
    }
    return out;
  }

  /** The likeliest sounds of each letter; the same one twice in a row is one long one. */
  private read(rows: Float32Array[]): string {
    const { P, S } = this.head;
    const many = P.length;
    let out = "";
    let last = -1;
    for (const row of rows) {
      const votes = Float32Array.from(this.get("outb").f);
      multiply(this.get("out"), row, votes);
      for (let s = 0; s < S; s++) {
        let best = 0;
        for (let k = 1; k < many; k++) if (votes[s * many + k]! > votes[s * many + best]!) best = k;
        if (best && best !== last) out += P[best]!;
        last = best;
      }
    }
    return out;
  }

  private stressed(sounds: string): string {
    if (sounds.includes(MAIN) || !hasVowel(sounds)) return sounds;
    return sounds.includes(SIDE) ? sounds.replace(SIDE, MAIN) : restress(MAIN + sounds);
  }
}
