// What a talk shows. The conversation writes it and React draws it, as in the first meeting, which has the same words
// and the same hanging decks and a good deal more around them (meeting/view.ts).

import { createStore, type StoreApi } from "zustand/vanilla";
import type { Step, Value } from "./steps";

// ---------- shared with the first meeting ----------

export interface Caption {
  /** Goes up with every new set of words, so that what belongs to older ones is left alone. */
  n: number;
  words: readonly string[];
  /** How many of them are heard, or written, by now. */
  lit: number;
  /** The words lie on the page but step out of sight. */
  off: boolean;
  /** Who wrote them and how long it took, or what a question refers to. */
  tag?: string;
}

/** What you say, on the line, while you say it, and for a moment after it. What you type stands there, too. */
export interface Heard {
  text: string;
  done: boolean;
}

/** What hangs from the line; `D` is what is drawn in it. */
export interface HangingOf<D> {
  /** Goes up with every deck that is hung up, so a new one never inherits the way of an old one. */
  n: number;
  step: string;
  deck: D;
  /** `up`: not here yet; `down`: hanging; `gone`: on its way back into the line. */
  at: "up" | "down" | "gone";
  /** The card that was chosen. */
  took: string | null;
  /** The card you mean, while you are still saying it. */
  near: string | null;
  /** The hand has moved since it hangs there: a card that came to lie under a resting hand is not meant by it. */
  stirred: boolean;
}

// ---------- a talk ----------

/** What is marked, moved to or written so far, before it is an answer. */
export interface Draft {
  /** Several: what is marked. */
  ids: readonly string[];
  /** Scale: the place. Null: nobody has moved it. */
  at: number | null;
  day: string | null;
  amount: number | null;
  /** Yes or no, while she asks for the reason. */
  yes: boolean | null;
  reason: string;
}

export const NO_DRAFT: Draft = { ids: [], at: null, day: null, amount: null, yes: null, reason: "" };

export interface TalkFoot {
  back: boolean;
  why: boolean;
  decide: boolean;
  unknown: boolean;
  later: boolean;
}

/** How much room there is, measured where the talk was put. */
export interface Room {
  w: number;
  h: number;
  /** `wide`: cards side by side; `half`: two in a row; `slim`: one under the other. */
  as: "wide" | "half" | "slim";
  /** One pixel of the design. */
  z: number;
  /** The height of the line. */
  line: number;
}

export interface TalkView {
  /** `thinks`: the next question is not here yet; `stuck`: it could not be had; `over`: there is none. */
  at: "opens" | "thinks" | "asks" | "stuck" | "over";
  caption: Caption | null;
  heard: Heard | null;
  hanging: HangingOf<Step> | null;
  draft: Draft;
  foot: TalkFoot | null;
  /** What she took their words for, until the next answer; `turn`: which answer it was. */
  understood: { text: string; by: "words" | "her" } | null;
  /** Something they said is being read by whoever put the talk up. */
  reads: boolean;
  /** You go by keys: the numbers are on the cards. */
  keys: boolean;
  /** The microphone. */
  ears: "never" | "off" | "open";
  /** The answer this question had before they went back to it. */
  was: Value | null;
  room: Room;
}

export type TalkStore = StoreApi<TalkView>;

export const createTalkView = (): TalkStore =>
  createStore<TalkView>()(() => ({
    at: "opens",
    caption: null,
    heard: null,
    hanging: null,
    draft: NO_DRAFT,
    foot: null,
    understood: null,
    reads: false,
    keys: false,
    ears: "never",
    was: null,
    room: { w: 0, h: 0, as: "wide", z: 1, line: 0 },
  }));
