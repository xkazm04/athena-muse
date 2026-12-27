// What the window and her three workers tell each other. Places in what was heard are counted in samples, 16000
// to the second, from the moment the microphone was opened.

/** A thought is written down in parts when it is long: `id` is the thought, `part` counts its parts. */
export interface PartOf {
  id: number;
  part: number;
}

// ---------- her ears: is somebody speaking, and have they finished?

export interface EarsFiles {
  runtime: ArrayBuffer;
  speech: ArrayBuffer;
  turn: ArrayBuffer;
}

export type ToEars =
  | { t: "load"; files: EarsFiles }
  /** Where the microphone sends its sound, and where what she hears is written down. */
  | { t: "mic"; port: MessagePort }
  | { t: "scribe"; port: MessagePort }
  | { t: "open" }
  | { t: "shut" }
  /** She is speaking herself: from now on only clear speech counts. */
  | { t: "guard"; on: boolean }
  /** This thought has been answered, or was none. */
  | { t: "close"; id: number }
  /** Up to `upto` it is written down for good; the next part begins there. */
  | ({ t: "cut"; upto: number } & PartOf)
  /** Her own voice was taken for somebody: how the room echoes is to be learned again. */
  | { t: "relearn" };

export type FromEars =
  | { t: "ready" }
  | { t: "no"; why: string }
  | { t: "trouble"; why: string }
  /** 32 ms went by. `quiet`: how long the thought has been quiet, null when nobody speaks. `last`: where speech was heard last. */
  | { t: "sound"; loud: number; wave: Float32Array; quiet: number | null; at: number; last: number }
  | { t: "start"; id: number }
  /** Whose voice it is: hers, coming back from the room, or somebody's. `from`: where somebody began, when that is known. */
  | { t: "own"; id: number; hers: boolean; from: number | null }
  /** How complete the thought sounds, 0 to 1, judged up to `upto`. */
  | { t: "whole"; id: number; whole: number; upto: number }
  /** They go on: what was judged so far does not count. */
  | { t: "again"; id: number }
  /** Nothing new came after the part that was cut off. */
  | { t: "same"; id: number }
  /** Her voice comes back into the microphone here (true), or not (false). */
  | { t: "room"; echo: boolean };

// ---------- the scribe: speech to words

export interface ScribeFiles {
  runtime: ArrayBuffer;
  encoder: ArrayBuffer;
  decoder: ArrayBuffer;
  pieces: ArrayBuffer;
}

/** From her ears: write this down. `done`: they are quiet now, so it is worth writing properly. */
export interface Write extends PartOf {
  done: boolean;
  upto: number;
  sound: Float32Array;
}

/** What makes sense to be said now. */
export interface Hints {
  names: readonly string[];
  short: readonly string[];
  person: boolean;
}

/** The dictionary of one accent, and the table and the network that both accents share. */
export interface BookFiles {
  words: ArrayBuffer;
  kinds: ArrayBuffer;
  letters: ArrayBuffer;
}

export type ToScribe =
  | { t: "load"; files: ScribeFiles }
  | { t: "ears"; port: MessagePort }
  | ({ t: "expect" } & Hints)
  /** First names and how they sound, with the dictionary that says how a new one sounds. */
  | { t: "names"; list: ArrayBuffer; book: BookFiles }
  | { t: "near"; ask: number; heard: string; home: boolean };

export type FromScribe =
  | { t: "ready" }
  | { t: "no"; why: string }
  | { t: "trouble"; id: number; why: string }
  | ({ t: "words"; done: boolean; upto: number; text: string; sure: number; near: { name: string; far: number } | null; seconds: number } & PartOf)
  | { t: "near"; ask: number; list: { name: string; far: number }[] };

// ---------- her quick voice: words to speech

export interface VoiceFiles {
  runtime: ArrayBuffer;
  graph: ArrayBuffer;
  index: ArrayBuffer;
  weights: ArrayBuffer[];
}

export type Accent = "us" | "gb";

export type ToVoice =
  | { t: "load"; files: VoiceFiles; voice: string; style: ArrayBuffer; accent: Accent; book: BookFiles }
  | { t: "style"; voice: string; style: ArrayBuffer }
  | { t: "book"; accent: Accent; book: BookFiles }
  /** How the person's name is said. `home`: it is written the way it sounds. */
  | { t: "name"; word: string; home: boolean }
  /** Sentence `k` of utterance `say`. */
  | { t: "say"; say: number; k: number; text: string; voice: string; accent: Accent }
  /** Nobody waits any longer for this utterance, or for one before it. */
  | { t: "cut"; say: number };

export type FromVoice =
  | { t: "ready"; pace: number }
  | { t: "no"; why: string }
  | ({ t: "said"; say: number; k: number } & Said);

/** One sentence. Without a sound when there was nothing to say, or when it failed (`why`). */
export type Said =
  | { empty: true; why?: string }
  | { empty: false; text: string; y: Float32Array; ms: number; sounds: string; times: number[]; words: [number, number][] };

/** Why something failed, as text that fits into a message. */
export const whyOf = (e: unknown) => String(e instanceof Error ? e.message : e).slice(0, 300);
