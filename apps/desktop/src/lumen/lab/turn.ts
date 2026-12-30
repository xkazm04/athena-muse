// Her turn (ADR 0203): her last words, and under them what she needs to know. It stands while the person changes something
// by hand, and is over once they answered it: with words, with a pick, an idea or an answered offer. Pure.

import type { Lab, LabRound } from "../../lib/contract";

/** Steps of the person after which she speaks again. */
const ANSWERS: ReadonlySet<LabRound["source"]> = new Set(["words", "answer", "idea", "offer"]);

/** Whether this lab shows that she talks, and does not keep questions ready: nothing in it says so by itself. */
export const talksIn = (lab: Lab): boolean => !!lab.turn?.wants?.length || lab.turn?.source === "draft" || lab.doing.some((d) => d.what === "map");

/** Her turn in `lab`, null when it is over. `had` is the one that stood, `over` the number of the newest that was answered. */
export function turnIn(lab: Lab, had: LabRound | null, over: number): { turn: LabRound | null; over: number } {
  const { turn: now, last } = lab;
  if (!now) return { turn: null, over };
  // what she found out for them is said for itself, and leaves open what she wants to know
  const turn = now.source === "page" && had && had.n < now.n ? had : now;
  // answered part by part, an offer is not done while one of them waits
  const part = last?.source === "offer" && !!lab.offer;
  const done = last && last.n > turn.n && ANSWERS.has(last.source) && !part ? turn.n : over;
  return { turn: turn.n > done ? turn : null, over: done };
}

/** Her words without the lines at their end that ask for something: those stand in a list of their own. */
export function herWords(turn: LabRound): string {
  let words = (turn.reply ?? "").trimEnd();
  for (const want of [...(turn.wants ?? [])].reverse()) {
    const line = want.trim();
    if (line && words.endsWith(line)) words = words.slice(0, -line.length).trimEnd();
  }
  return words;
}
