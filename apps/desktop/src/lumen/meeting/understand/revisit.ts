// "Change the voice", "can we go back to the light?": a step that was settled is opened again by its name.

import type { StepId } from "../kept";
import { REQUEST, SHOWN } from "./choice";
import { phrases, says } from "./phrases";
import type { Sentence } from "./sentence";
import { isContent } from "./small";
import type { Asked, Meaning } from "./types";
import { STEP_NAMES } from "./words";

const ANOTHER = "different|another|other|new|غير|اخر|اخرى";
const CHANGES = new RegExp(
  ` (?:change|changing|redo|redoing|edit|correct|fix|adjust|switch|reopen|revisit|reconsider|go back to|going back to|back to|return to|go to|again|once more|changed my mind about|wrong with|not happy with|don't like|hate|${ANOTHER}|غيري|تغيير|ارجعي الى|العوده الى) `,
);

/** The step a sentence names, when it says nothing else. */
function stepNamed(s: Sentence): StepId | null {
  for (const [step, ways] of STEP_NAMES)
    for (const { words } of ways) {
      const at = s.words.findIndex((_, i) => words.every((w, k) => s.words[i + k] === w));
      if (at >= 0 && !s.words.some((w, i) => (i < at || i >= at + words.length) && isContent(w))) return step;
    }
  return null;
}

/** She called them something else. */
const NOT_MY_NAME = phrases(`
  that's not my name, that isn't my name, that is not my name, not my name, my name is wrong, you got my name wrong, you have my name wrong, wrong name, that's the wrong name, that's the wrong name for me,
  you said my name wrong, you wrote my name wrong, my name is spelled differently, my name is written differently, that's not how my name is spelled, that's not how you spell my name, ليس هذا اسمي, هذا ليس اسمي
`);

export function revisited(s: Sentence, asked: Asked): Meaning | null {
  if (asked.step !== "name" && asked.settled.includes("name") && says(s, NOT_MY_NAME)) return { kind: "go", step: "name" };
  // "does my voice go to OpenAI?" wants to know something, and to go nowhere
  if (!CHANGES.test(s.t) || (s.asks && !REQUEST.test(s.t) && !/ (?:how|what) about /.test(s.t))) return null;
  const step = stepNamed(s);
  // "can I change my mind?" does not ask for another engine
  if (!step || (step === "engine" && / (?:my|your) mind /.test(s.t))) return null;
  if (step === asked.step) return !SHOWN.has(step) ? null : new RegExp(` (?:change|switch|don't like|hate|${ANOTHER}) `).test(s.t) ? { kind: "next" } : { kind: "repeat" };
  if (asked.settled.includes(step)) return { kind: "go", step };
  return s.asks ? { kind: "ask", about: "change" } : null;
}
