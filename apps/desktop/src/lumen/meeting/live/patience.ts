// How long the quiet has to last before it is her turn. Smart Turn listens to how a sentence ends, the words say
// whether something is still missing, and both have a say: a person who pauses to think is not finished, and a
// person who has answered does not want to wait.
//
// Measured with made-up people: of 98 whole sentences half were answered within 0.48 s of their end, 80 within
// 0.7 s and none after more than 1.6 s. One that was left in the middle has 3.2 s: with 1.5 or 2.5 s of quiet in
// it, 10 of 12 stayed one thought. The other two were written down as another, whole one ("I'd like a plant").

import { brokenOff, goesOn, isComplete, isQuestion, neverEnds, saysName, wordsIn } from "./phrases";

/** What is known when somebody pauses. */
export interface Pause {
  text: string;
  /** How complete it sounded, 0 to 1; null while that is still being judged. */
  whole: number | null;
  /** How sure the words are, 0 to 1. */
  sure: number;
  /** ms since they began. */
  since: number;
  /** Her question is for a first name. */
  person?: boolean;
  /** This already answers what she asked. */
  counts?: (text: string) => boolean;
}

/** ms for somebody who stopped in the middle of a sentence. It was 1300 once, and "Um, I think we should" went to
 *  the engine as a question. */
const THINKING = 3200;

/** ms of quiet. */
export function patience({ text, whole, sure, since, person, counts }: Pause): number {
  if (whole === null) return 900;
  const n = wordsIn(text).length;
  const bySound = whole >= 0.8 ? 380 : whole >= 0.5 ? 520 : whole >= 0.25 ? 950 : 1500;

  // An answer to her question needs the least: "Later." has nothing to come after it, however it sounded.
  // Only not while it stops at an "and" or a "but": the scribe puts a full stop there, too.
  if (isComplete(text) || (n < 5 && counts?.(text) && !neverEnds(text))) {
    if (/[,;:–—-]\s*$/.test(text)) return 640; // "Yes," may go on
    return goesOn(text) && !/[?!.]$/.test(text) ? 900 : Math.min(bySound, 420);
  }
  if (person && n < 7 && saysName(text)) return Math.min(bySound, 520);

  let ms = bySound;
  // Smart Turn was taught with sentences: a few words alone sound unfinished to it.
  if (person && n < 6) ms = Math.min(ms, 800);
  else if ((n < 4 && !goesOn(text)) || (n > 2 && sure > 0.8 && isQuestion(text))) ms = Math.min(ms, 850);
  if (n > 1 && brokenOff(text, whole)) ms = THINKING;
  else if (n > 1 && goesOn(text) && !/[?!]$/.test(text)) {
    // Something may be missing, even when it sounded like an end. A comma alone is only the scribe's guess, and it
    // likes to put one after whole sentences, so there a clear end counts more.
    const onlyAComma = whole > 0.9 && !goesOn(text.replace(/[,;:–—\s]+$/, ""));
    ms = Math.max(ms, onlyAComma ? 640 : 1300);
  }
  return since > 7000 ? ms + 200 : ms; // whoever tells something long thinks in between
}
