// Her ears, part two: speech to words, with Moonshine on this computer's processor. While somebody speaks it
// writes what it has so far; when they pause it writes the piece again, properly. Only the newest request counts.
//
// Two helpers for what makes sense here: the names that may come get a small push while the words are written,
// and a very short answer ("yeah", "later") is also compared with the answers that fit now.

import type { Hints } from "./messages";
import { looping, once, Pieces } from "./pieces";

/** Moonshine, as the scribe needs it. */
export interface Hearing {
  /** Listens to a piece of sound; what follows is about that one. */
  listen(sound: Float32Array): Promise<void>;
  /** The scores after `piece`, going on from the step before (1 begins). */
  next(piece: number): Promise<Float32Array>;
  /** The scores at every place of several rows of pieces at once, each row on its own. */
  rows(rows: BigInt64Array, count: number): Promise<{ scores: Float32Array; pieces: number }>;
}

export interface Written {
  text: string;
  /** 0 to 1. */
  sure: number;
  /** The expected answer closest to it, and how much less likely it was; null when none was compared. */
  near: { name: string; far: number } | null;
}

/** A name in the tree of what may come: the pieces that go on from here, each with its push. */
interface Branch {
  push: number;
  next: Map<number, Branch>;
}

const BEGIN = 1;
const END = 2;
/** How much a name is preferred: enough for "Claude" over "cloud", too little to be heard where nobody said it. */
const PUSH = 5;
/** An expected answer is taken when it is at most this much less likely than what was written, and likely at all. */
const CLOSE = 4.5;
const LIKELY = -9;

const branch = (push = 0): Branch => ({ push, next: new Map() });

/** The logarithm of the sum of all likelihoods in a row of scores: what makes them comparable. */
function whole(scores: Float32Array, from: number, count: number): number {
  let most = -Infinity;
  for (let i = from; i < from + count; i++) most = Math.max(most, scores[i]!);
  let sum = 0;
  for (let i = from; i < from + count; i++) {
    const d = scores[i]! - most;
    if (d > -16) sum += Math.exp(d);
  }
  return most + Math.log(sum);
}

export class Scribe {
  private names = branch();
  private answers: { text: string; pieces: number[] }[] = [];

  constructor(
    private readonly hearing: Hearing,
    private readonly pieces: Pieces,
  ) {}

  /** `people`: first names from everywhere, for the one question that asks for one. */
  expect({ names, short }: Hints, people: readonly string[] = []) {
    this.names = branch();
    for (const name of [...names, ...people]) {
      const pieces = this.pieces.of(name);
      if (pieces.includes(-1)) continue;
      let at = this.names;
      pieces.forEach((piece, i) => {
        let next = at.next.get(piece);
        if (!next) at.next.set(piece, (next = branch()));
        // the first piece of a long name begins many other words, too
        next.push = Math.max(next.push, PUSH * (i === 0 && pieces.length > 1 ? 0.4 : 1));
        at = next;
      });
    }
    this.answers = short.map((text) => ({ text, pieces: this.pieces.of(text) })).filter((a) => !a.pieces.includes(-1) && a.pieces.length < 9);
  }

  /** Writes down a piece of sound at 16 kHz; null when `stop` says that a newer one waits. */
  async write(sound: Float32Array, done: boolean, stop: () => boolean = () => false): Promise<Written | null> {
    await this.hearing.listen(sound);
    const seconds = sound.length / 16000;
    const longest = Math.ceil(seconds * 6.5) + 3;
    const out: number[] = [];
    let open = [this.names];
    let first: Map<number, number> | null = null;
    let sum = 0;
    let piece = BEGIN;
    for (let i = 0; i < longest; i++) {
      if (stop()) return null;
      const scores = await this.hearing.next(piece);
      const all = whole(scores, 0, scores.length);
      if (!i && done && seconds < 2.6) first = new Map(this.answers.map((a) => [a.pieces[0]!, scores[a.pieces[0]!]! - all]));
      piece = best(scores, open);
      sum += scores[piece]! - all;
      open = [this.names, ...open.flatMap((b) => b.next.get(piece) ?? [])];
      if (piece === END) break;
      out.push(piece);
      if (out.length > 12 && looping(out)) {
        out.length -= 8;
        break;
      }
    }
    const text = once(this.pieces.text(out).replace(/^["'“‘]+(?=\S)|(?<=\S)["'”’]+$/g, ""), !done);
    const sure = Math.exp(sum / Math.max(1, out.length + 1));
    return this.fitting({ text, sure, near: null }, sum, first);
  }

  /** A very short answer is compared with those that make sense now. */
  private async fitting(written: Written, sum: number, first: Map<number, number> | null): Promise<Written> {
    if (!first || !this.answers.length || written.text.split(" ").length > 3) return written;
    const answer = await this.nearest(first);
    if (!answer || answer.text === written.text) return written;
    const far = sum - answer.sum;
    const taken = far < CLOSE && answer.sum > LIKELY;
    return { ...written, text: taken ? answer.text : written.text, near: { name: answer.text, far } };
  }

  /** The likeliest expected answer: all of them at once, but only those that could begin like this. */
  private async nearest(first: Map<number, number>): Promise<{ text: string; sum: number } | null> {
    const begins = (a: { pieces: number[] }) => first.get(a.pieces[0]!)!;
    const sorted = [...this.answers].sort((a, b) => begins(b) - begins(a));
    const rows = sorted.filter((a) => begins(a) > begins(sorted[0]!) - 7).slice(0, 10);
    const length = Math.max(...rows.map((a) => a.pieces.length)) + 1;
    const input = new BigInt64Array(rows.length * length).fill(BigInt(END));
    rows.forEach((a, i) => {
      input[i * length] = BigInt(BEGIN);
      a.pieces.forEach((p, k) => (input[i * length + 1 + k] = BigInt(p)));
    });
    const { scores, pieces } = await this.hearing.rows(input, rows.length);
    let best: { text: string; sum: number } | null = null;
    rows.forEach((a, i) => {
      let sum = 0;
      [...a.pieces, END].forEach((p, k) => {
        const from = (i * length + k) * pieces;
        sum += scores[from + p]! - whole(scores, from, pieces);
      });
      if (!best || sum > best.sum) best = { text: a.text, sum };
    });
    return best;
  }
}

/** The likeliest piece, once the names that could go on here got their push. */
function best(scores: Float32Array, open: readonly Branch[]): number {
  let piece = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i]! > scores[piece]!) piece = i;
  let most = scores[piece]!;
  for (const { next } of open)
    for (const [p, { push }] of next)
      if (scores[p]! + push > most) {
        most = scores[p]! + push;
        piece = p;
      }
  return piece;
}
