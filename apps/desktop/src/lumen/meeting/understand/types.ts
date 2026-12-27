// What the reader is asked, and what it can answer (ADR 0113, 0114). The page says which question is open and
// what can be picked; it gets one meaning back and decides what happens. Nothing in this file does anything.
//
// The rule behind every meaning: nobody may be taken to have chosen what they did not choose. In doubt it is
// `said` or `ask`, never `pick`, and there is no meaning that signs.

import type { StepId } from "../kept";
import type { PictureOf } from "../types";
import type { About } from "./questions";

export type { StepId };

/**
 * A choice as the page shows it. `words`: what stands on it, and any other way to say it that only the page knows. Where
 * every choice is an amount ("$20"), its id is the number, and another amount may come back as an id that has no card.
 */
export interface Choice {
  id: string;
  words: readonly string[];
}

/**
 * What is open right now. While she is only talking there are no choices, and nothing in `can` but perhaps `skip`; a few
 * words that seem to answer something come back as `said` then, and the page may read them again once it asks.
 */
export interface Asked {
  step: StepId;
  /** What can be picked now, in the order they stand on the page. None while she is only talking. */
  choices: readonly Choice[];
  /** What is being shown or heard as a trial: "that one" and "yes" keep it, "next" goes on from it. */
  tried?: string;
  /** What she would take. */
  suggested?: string;
  can: { back: boolean; later: boolean; skip: boolean; decide: boolean };
  /** What can be gone back to by name ("change the voice"). */
  settled: readonly StepId[];
  /** The choices of every step that can be decided at any time ("use Claude, keep it short, and make it dark"). */
  all?: Partial<Record<StepId, readonly Choice[]>>;
  /** What is set now, where a sentence may name only one side of it. */
  now?: { manner?: string };
}

export type Meaning =
  /**
   * `sure`: 1 said so, .9 only named, .7 in passing, .5 by its sound alone. `first`: show it or play it, do not keep it
   * yet; where a step shows nothing, speak of it and ask. Whatever was only found by its sound comes with `first`.
   */
  | { kind: "pick"; id: string; sure: number; first?: true }
  /** Several things in one breath, or one thing for another step than the open one. */
  | { kind: "many"; set: Partial<Record<StepId, string>> }
  /** The one being tried. */
  | { kind: "keep" }
  /** `onward`: they said "go on". That is the next one here, a yes where one is waited for, and otherwise she has
   *  the word again. */
  | { kind: "next"; onward?: true }
  | { kind: "previous" }
  | { kind: "all" }
  /** You choose. */
  | { kind: "decide" }
  /** Not sure yet. */
  | { kind: "later" }
  | { kind: "back" }
  /** `all`: every question that is still to come, not only this one. */
  | { kind: "skip"; all?: true }
  | { kind: "repeat" }
  /** Say less from now on. */
  | { kind: "shorter" }
  /** They need a moment: she waits, nothing is answered. */
  | { kind: "wait" }
  /** Enough of this sentence. */
  | { kind: "hush" }
  /** Her sound goes off; `speak` brings it back. */
  | { kind: "quiet" }
  | { kind: "speak" }
  /** The microphone closes; `listen` opens it. */
  | { kind: "deaf" }
  | { kind: "listen" }
  /** Go back to that step, or change what was decided there. */
  | { kind: "go"; step: StepId }
  | { kind: "name"; name: string; spelled: boolean }
  /** `asks`: it was put as a question about the world ("how do I sell my house?"), so it is read back before it counts. */
  | { kind: "wish"; text: string; short: string; picture: PictureOf; asks?: true }
  | { kind: "fix"; what: "name" | "wish"; text: string }
  | { kind: "yes"; onward?: true }
  | { kind: "no" }
  /** A question. `about`: the prepared answer that fits, or null for her mind. */
  | { kind: "ask"; about: About | null }
  /**
   * Something else that is worth an answer, and never an answer to the open question, not even where that one takes the
   * person's own words. `as`: a greeting, a thank you, or praise that did not say "keep it".
   */
  | { kind: "said"; as?: "hello" | "thanks" | "praise" }
  /** Noise, a nod, half a sentence. */
  | { kind: "nothing" };

export type Kind = Meaning["kind"];
