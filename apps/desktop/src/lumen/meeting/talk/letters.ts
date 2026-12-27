// Messages the person wrote to somebody else, where they hand them to her for their twin. What is pasted there is
// one, wherever the cursor stands, and so is what is written at some length. None of it is a word to her, and none of
// it reaches her mind before they have said that it may be read.

import type { Meaning } from "../understand";

/** Fewer words than this are said to her, and are no message. */
const FEW = 4;
/** A command to her is not longer than this, a polite word shorter still, and a question to her not twice as long. */
const COMMAND = 8;
const POLITE = 5;

/** Two empty lines, one under the other, stand between two messages; one alone is a paragraph. */
const BETWEEN = /\n(?:[ \t]*\n){2,}/;

const words = (text: string) => text.trim().split(/\s+/).length;

export const lettersIn = (text: string): string[] =>
  text
    .replace(/\r\n?/g, "\n")
    .split(BETWEEN)
    .map((s) => s.trim())
    .filter(Boolean);

/** What was pasted into her own line, as messages; none when it is only a word or two. */
export const pastedLetters = (text: string): string[] => (words(text) < FEW ? [] : lettersIn(text));

/** This was written where she takes messages, and it is one of them. `x`: what it would mean, had it been said to her. */
export function isLetter(text: string, x: Meaning): boolean {
  const n = words(text);
  if (n < FEW) return false;
  if (x.kind === "wish" || x.kind === "nothing") return true;
  if (x.kind === "said") return !x.as || n > POLITE;
  if (x.kind === "ask") return x.about === null || n > 2 * COMMAND;
  return n > COMMAND;
}
