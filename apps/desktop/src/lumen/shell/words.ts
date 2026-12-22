// Athena's words: one voice, said in one of three places (Voice.tsx). A track says a line with `say()`,
// which types it in; her turn from `/run` streams into the same voice. The full line is known before it
// is typed (`full`), so a reply takes its final size first and never jumps while she types.
//
// Beside her text, her spoken line (voicelines): what she says aloud once speaking is on, her own words for
// the ear, shorter and more direct than the text, which stays whole on screen. A line of the window's own
// comes with its voice line from the catalog (`lumen/voice/lines.ts`); her turn's comes from the daemon
// (`spoken`). The reading (`lumen/voice/readout.ts`) speaks it, and reads the text as before without one.

import { create } from "zustand";
import { motionStilled } from "../../ui/look";

export interface VoiceState {
  /** The whole line, as far as it is known (a streaming turn grows it). */
  full: string;
  /** How much of it shows; equal to `full.length` once typed. */
  shown: number;
  /** The question it answers, shown as "You: …" before her words. */
  you: string | null;
  /** Typing or streaming. */
  speaking: boolean;
  /** What she is doing now in a turn (a tool's label), shown small; "" when nothing. */
  doing: string;
  /** The engine that answered is scripted (her turn's `start` said so). */
  simulated: boolean;
  /** Her turn stopped with a reason (shown verbatim). */
  failed: boolean;
  /** A new number per reply: a folded or hidden reply opens again with the next one. */
  seq: number;
  /** Her spoken line for this reply, "" when it has none (the reading then reads `full`); read it with `spokenOf`. */
  spoken: Spoken;
  /** The project her words belong to, shown only while it is open (`useAway`); null: they belong anywhere. */
  where: string | null;
}

/**
 * A voice line, or how to word it when it is said: a line from the catalog follows the talking tone she keeps
 * at that moment (`lumen/voice/lines.ts`), which may arrive after the line is shown (a stage's first line).
 */
export type Spoken = string | (() => string);

/** A line of hers as it is shown and as it is said aloud. */
export interface Line {
  text: string;
  spoken: Spoken;
}

/** The voice line as it is said now. */
export function spokenOf({ spoken }: { spoken: Spoken }): string {
  return typeof spoken === "function" ? spoken() : spoken;
}

const EMPTY: VoiceState = { full: "", shown: 0, you: null, speaking: false, doing: "", simulated: false, failed: false, seq: 0, spoken: "", where: null };

export const useVoice = create<VoiceState>()(() => ({ ...EMPTY }));

/** The project open on the stage, set by the shell from the address; null on a page of no project. */
export const useHere = create<{ id: string | null }>()(() => ({ id: null }));

export function setHere(id: string | null): void {
  if (useHere.getState().id !== id) useHere.setState({ id });
}

/** Her words belong to another project than the one open: they wait there, unseen here. */
export function useAway(): boolean {
  const where = useVoice((s) => s.where);
  const here = useHere((s) => s.id);
  return where !== null && where !== here;
}

/** Characters per second when she types a line. */
export const CPS = 95;

let typing: AbortController | null = null;

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      resolve();
    });
  });

/** She says a line, with its voice line when it is a `Line`. Calm motion or reduced motion shows it at once. Resolves when it is typed. */
export async function say(line: string | Line, { you }: { you?: string } = {}): Promise<void> {
  typing?.abort();
  const ctl = new AbortController();
  typing = ctl;
  const seq = useVoice.getState().seq + 1;
  const still = motionStilled();
  const { text, spoken } = typeof line === "string" ? { text: line, spoken: "" } : line;
  const where = useHere.getState().id;
  useVoice.setState({ full: text, shown: still ? text.length : 0, you: you ?? null, speaking: !still, doing: "", failed: false, seq, spoken, where });
  if (still) return;
  // A few characters per frame-sized step, so a long line still types at CPS without a render per character.
  const step = 3;
  for (let i = 0; i < text.length && !ctl.signal.aborted; i += step) {
    useVoice.setState({ shown: Math.min(text.length, i + step) });
    await sleep((1000 / CPS) * step, ctl.signal);
  }
  if (typing === ctl) {
    useVoice.setState({ shown: text.length, speaking: false });
    typing = null;
  }
}

/** Her turn begins: the question shows, her words follow as they stream. `where`: the project the turn is
 *  in, by default the one open. */
export function beginTurn(you: string, where: string | null = useHere.getState().id): void {
  typing?.abort();
  typing = null;
  useVoice.setState({ full: "", shown: 0, you, speaking: true, doing: "", simulated: false, failed: false, seq: useVoice.getState().seq + 1, spoken: "", where });
}

export function turnSimulated(on: boolean): void {
  useVoice.setState({ simulated: on });
}

export function turnText(delta: string): void {
  const full = useVoice.getState().full + delta;
  useVoice.setState({ full, shown: full.length, doing: "" });
}

/** Her turn's spoken line (`spoken`, before `done`). */
export function turnSpoken(line: string): void {
  useVoice.setState({ spoken: line });
}

export function turnDoing(label: string): void {
  useVoice.setState({ doing: label });
}

/** Her turn ended; `reason` when it stopped, shown verbatim in place of what did not come. */
export function endTurn(reason?: string): void {
  const s = useVoice.getState();
  if (reason) {
    const full = s.full ? `${s.full}\n${reason}` : reason;
    useVoice.setState({ full, shown: full.length, speaking: false, doing: "", failed: true });
  } else useVoice.setState({ speaking: false, doing: "", shown: s.full.length });
}

/** Skip: the line shows whole at once. */
export function finishTyping(): void {
  typing?.abort();
  typing = null;
  const s = useVoice.getState();
  useVoice.setState({ shown: s.full.length, speaking: false });
}

export function resetVoice(): void {
  typing?.abort();
  typing = null;
  useVoice.setState({ ...EMPTY });
}
