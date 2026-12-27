// Her own words, written down again: what the microphone picks up from the loudspeaker is not an answer. room.ts
// compares the sound; here the words are compared, for what the sound did not tell.
//
// An echo comes back at once. So it can only hold what she has said since this piece of sound began, and never
// what she said long before or is about to say: people may use those words, too. "Hold on a second" after her
// "Hold on to that thought", or "Ask me" after her "you can ask me why", are not her echo.

import type { Sound } from "../types";
import { plain, wordsIn } from "./phrases";

export type HerWords = Pick<Sound, "progress" | "lately">;

/** She says a word in about this time. */
const WORD_MS = 280;

/** The words she has said in the last `ms`, with the one she is just saying, and a few more to be sure. */
export function lastWords(her: HerWords, ms: number): string[] {
  const k = Math.ceil(Math.max(0, ms) / WORD_MS) + 3;
  const now = her.progress();
  if (!now) return her.lately.slice(-k);
  const bare = (words: readonly string[]) => words.map(plain).filter(Boolean);
  const said = bare(now.text.slice(0, now.heard + 1));
  if (said.length >= k) return said.slice(-k);
  // `lately` already holds all of the line she says now, also what nobody has heard yet
  const before = her.lately.slice(0, her.lately.length - bare(now.text).length);
  return [...before.slice(said.length - k), ...said];
}

/** The words around the one she is just saying. */
export function wordsAround(her: HerWords, before = 14): string[] {
  const now = her.progress();
  return now ? now.text.slice(Math.max(0, now.heard - before), now.heard + 3) : [];
}

/** The same words in the same order: nearly all of them are found in what she said. */
export function repeats(text: string, said: readonly string[]): boolean {
  const words = wordsIn(text);
  if (!words.length) return true;
  if (words.length === 1) return words[0]!.length > 3 && said.includes(words[0]!); // "yes" is too short to tell
  let found = 0;
  let from = 0;
  for (const word of words) {
    const at = said.indexOf(word, from);
    if (at < 0) continue;
    found++;
    from = at + 1;
  }
  return found / words.length > 0.7;
}

/**
 * How much of a text, 0 to 1, stands in one piece in what she is saying, letter by letter. In a room with an echo
 * her words are written down a little wrong: "it cost the same and is to minutes" for "It costs the same, and it is
 * two minutes". Above .72 it is hers.
 */
export function likeness(text: string, said: readonly string[]): number {
  const bare = (s: string) => plain(s).replace(/[^\p{L}\p{N}]/gu, "");
  const a = bare(text);
  const b = bare(said.join(" "));
  if (a.length < 8 || !b) return 0;
  let row = new Array<number>(b.length + 1).fill(0); // it may begin anywhere in b
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return 1 - Math.min(...row) / a.length;
}
export const HERS = 0.72;

/** Somebody began while her echo was still in the room: up to four words at the beginning are hers, not theirs. */
export function withoutHers(text: string, hers: readonly string[] | null): string {
  if (!hers || !text) return text;
  const words = text.split(/\s+/);
  let theirs = 0;
  let from = 0;
  while (theirs < Math.min(4, words.length)) {
    const word = plain(words[theirs]!);
    const first = theirs === 0; // the very first may be only the end of a word
    const at = hers.findIndex((x, i) => i >= from && !!word && (x === word || (first && word.length > 1 && x.endsWith(word))));
    if (at < 0) break;
    from = at + 1;
    theirs++;
  }
  return words.slice(theirs).join(" ");
}
