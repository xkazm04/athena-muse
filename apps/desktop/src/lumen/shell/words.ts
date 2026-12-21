// Athena's words: one voice, said in one of three places (Voice.tsx). A track says a line with `say()`,
// which types it in; her turn from `/run` streams into the same voice. The full line is known before it
// is typed (`full`), so a reply takes its final size first and never jumps while she types.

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
}

const EMPTY: VoiceState = { full: "", shown: 0, you: null, speaking: false, doing: "", simulated: false, failed: false, seq: 0 };

export const useVoice = create<VoiceState>()(() => ({ ...EMPTY }));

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

/** She says a line. Calm motion or reduced motion shows it at once. Resolves when it is typed. */
export async function say(text: string, { you }: { you?: string } = {}): Promise<void> {
  typing?.abort();
  const ctl = new AbortController();
  typing = ctl;
  const seq = useVoice.getState().seq + 1;
  const still = motionStilled();
  useVoice.setState({ full: text, shown: still ? text.length : 0, you: you ?? null, speaking: !still, doing: "", failed: false, seq });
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

/** Her turn begins: the question shows, her words follow as they stream. */
export function beginTurn(you: string): void {
  typing?.abort();
  typing = null;
  useVoice.setState({ full: "", shown: 0, you, speaking: true, doing: "", simulated: false, failed: false, seq: useVoice.getState().seq + 1 });
}

export function turnSimulated(on: boolean): void {
  useVoice.setState({ simulated: on });
}

export function turnText(delta: string): void {
  const full = useVoice.getState().full + delta;
  useVoice.setState({ full, shown: full.length, doing: "" });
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
