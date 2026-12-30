// Athena's words: one voice, said in one of three places (Voice.tsx). A track says a line with `say()`,
// which types it in; her turn from `/run` streams into the same voice. The full line is known before it
// is typed (`full`), so a reply takes its final size first and never jumps while she types.
//
// Beside her text, her spoken line (voicelines): what she says aloud once speaking is on, her own words for
// the ear, shorter and more direct than the text, which stays whole on screen. A line of the window's own
// comes with its voice line from the catalog (`lumen/voice/lines.ts`); her turn's comes from the daemon
// (`spoken`). The reading (`lumen/voice/readout.ts`) speaks it, and reads the text as before without one.
//
// A turn asked in the dock keeps its own words (`answerTurn`) while other lines are said: leaving its
// project does not end it, and coming back shows it, still coming or whole (ADR NEXT-i, lumen.md).

import { create } from "zustand";
import type { KeptMemory } from "../../lib/contract";
import { perFrame } from "../../lib/perFrame";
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
  /** What she kept on the way (ADR 0137), under her words with its way back. */
  remembered: readonly KeptMemory[];
  /** The engine that answered is scripted (her turn's `start` said so). */
  simulated: boolean;
  /** Her turn stopped with a reason (shown verbatim). */
  failed: boolean;
  /** Why it ended before it was whole (stopped, cut, lost), "" when it did not: the last line of `full`,
   *  shown under her words so a long reply never scrolls it out of sight. */
  why: string;
  /** The code of that, where the daemon gave one. */
  code?: string;
  /** A new number per reply: a folded or hidden reply opens again with the next one. */
  seq: number;
  /** Her spoken line for this reply, "" when it has none (the reading then reads `full`); read it with `spokenOf`. */
  spoken: Spoken;
  /** The project her words belong to, shown only while it is open (`useAway`); null: they belong anywhere. */
  where: string | null;
  /** A turn's words: the project that was open when it was asked; absent on a line said to the window. */
  from?: string | null;
  /** The stream of her turn was lost before it ended: reads the kept reply back. */
  lost: (() => void) | null;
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

const EMPTY: VoiceState = { full: "", shown: 0, you: null, speaking: false, doing: "", remembered: [], simulated: false, failed: false, why: "", seq: 0, spoken: "", where: null, from: undefined, lost: null };

export const useVoice = create<VoiceState>()(() => ({ ...EMPTY }));

/** The project open on the stage, set by the shell from the address; null on a page of no project. */
export const useHere = create<{ id: string | null }>()(() => ({ id: null }));

export function setHere(id: string | null): void {
  if (useHere.getState().id === id) return;
  useHere.setState({ id });
  const turn = held.get(id);
  if (!turn) return;
  if (useVoice.getState().seq !== turn.seq) take(turn);
  settle(turn);
}

/** The turns whose words the person has not seen whole, by the project they belong to. */
const held = new Map<string | null, VoiceState>();

let numbered = 0;
/** A new number per reply, never one given before: a turn's words come back under their own. */
const nextSeq = (): number => (numbered = Math.max(numbered, useVoice.getState().seq) + 1);

/** The reply whose words came, or came back, since this stage opened: the person may not have read it yet. */
let fresh: number | null = null;

/** The stage is left: a reply that stood whole on it was seen there. */
export function leaveStage(): void {
  fresh = null;
}

/** Her reply stands on this stage, still coming or not read yet. */
function replyStands(): boolean {
  const { from, where, speaking, lost, seq } = useVoice.getState();
  if (from === undefined || (where !== null && where !== useHere.getState().id)) return false;
  return speaking || lost !== null || seq === fresh;
}

/** The voice takes a turn's words, over whatever it says now. */
function take(turn: VoiceState): void {
  typing?.abort();
  typing = null;
  letGo();
  fresh = turn.seq;
  useVoice.setState({ ...turn });
}

/** Seen whole where it belongs: it need not come back. */
function settle(turn: VoiceState): void {
  const here = useHere.getState().id;
  if (!turn.speaking && !turn.lost && (turn.where === null || turn.where === here)) held.delete(turn.where);
}

export interface TurnWords {
  simulated: (on: boolean) => void;
  text: (delta: string) => void;
  doing: (label: string) => void;
  remembered: (memory: KeptMemory) => void;
  spoken: (line: string) => void;
  /** It ended; `reason` when it stopped, shown verbatim in place of what did not come. */
  end: (reason?: string, code?: string) => void;
  /** Its stream was lost: `why` stands under what came, and `again` reads the kept reply. */
  lost: (why: string, again: () => void) => void;
  /** The reply as the conversation kept it, in place of what streamed; `reason` when it was stopped,
   *  which is no failure when the person stopped it (`asked`). */
  kept: (text: string, reason?: string, asked?: boolean) => void;
  /** The person stopped it: `why` stands under what came, as a fact and not a failure. */
  stopped: (why: string) => void;
  /** It was stopped by the next question: nothing of it is to come back. */
  drop: () => void;
}

/** The words of a turn asked in the dock. They show as they come, stay with their project while the
 *  person is elsewhere or another line is said, and come back when that project is open again. A newer
 *  turn of the same project replaces them. */
export function answerTurn(you: string, where: string | null): TurnWords {
  let turn: VoiceState = { ...EMPTY, you, speaking: true, seq: nextSeq(), where, from: useHere.getState().id };
  held.set(where, turn);
  take(turn);
  /** The words so far, without the reason `lost` put under them. */
  let streamed = "";
  const put = (more: Partial<VoiceState>) => {
    // words still gathering for the next frame come first
    const patch = gathering.take() ? { full: streamed, doing: "", ...more } : more;
    if (held.has(where) && held.get(where) !== turn) return; // a newer turn of this project took over
    turn = { ...turn, ...patch };
    turn.shown = turn.full.length;
    held.set(where, turn);
    if (useVoice.getState().seq === turn.seq || (where !== null && where === useHere.getState().id)) take(turn);
    if (useVoice.getState().seq === turn.seq) settle(turn);
  };
  const gathering = perFrame(() => put({ full: streamed, doing: "" }));
  const under = (words: string, reason?: string) => (reason ? (words ? `${words}\n${reason}` : reason) : words);
  const ended = (words: string, why = "") => ({ full: under(words, why), why, speaking: false, doing: "" });
  return {
    drop: () => {
      gathering.take();
      if (held.get(where) === turn) held.delete(where);
    },
    simulated: (simulated) => put({ simulated }),
    text: (delta) => {
      streamed += delta;
      gathering.ask();
    },
    doing: (doing) => put({ doing }),
    remembered: (memory) => put({ remembered: [...turn.remembered, memory] }),
    spoken: (spoken) => put({ spoken }),
    end: (reason, code) => put({ ...ended(streamed, reason), code, failed: !!reason, lost: null }),
    stopped: (why) => put({ ...ended(streamed, why), failed: false, lost: null }),
    lost: (why, again) => put({ ...ended(streamed, why), failed: true, lost: again }),
    kept: (text, reason, asked) => {
      streamed = text;
      put({ ...ended(text, reason), failed: !!reason && !asked, lost: null });
    },
  };
}

/** Whether the thread on Home shows the conversation outside any project now, and the reply that was read
 *  there last. */
const useThread = create<{ on: boolean; read: number | null }>()(() => ({ on: false, read: null }));

/** The replies that stood whole before the person, on whatever page: by their number. */
const stood = new Set<number>();
export const stoodWhole = (seq: number): void => void stood.add(seq);
export const hasStood = (seq: number): boolean => stood.has(seq);

/** Words of a turn outside any project, which the thread on Home shows whole. */
const threads = ({ where, from }: VoiceState): boolean => where === null && from !== undefined;

/** The thread on Home came on screen, or left it (ADR 0119). While it is there the voice shows no second
 *  copy of what she says in it, in none of its three places; she is read aloud all the same. A reply that
 *  stood whole in it was read there and does not come up over the next page, but one still coming, or
 *  (`aloud`) still being read out, goes on with the person. */
export function threadShows(on: boolean, aloud = false): void {
  const s = useVoice.getState();
  const read = !on && threads(s) && !s.speaking && !s.lost && !aloud;
  if (read) stoodWhole(s.seq);
  useThread.setState(read ? { on, read: s.seq } : { on });
}

/** Her words are not for the voice to show here: they belong to another project than the one open and wait
 *  there, or the thread on Home has them. */
export function useAway(): boolean {
  const where = useVoice((s) => s.where);
  const here = useHere((s) => s.id);
  const inThread = useVoice(threads);
  const seq = useVoice((s) => s.seq);
  const { on, read } = useThread();
  return (where !== null && where !== here) || (inThread && (on || read === seq));
}

/** What the voice says now is a reply the thread on Home shows, so its reading controls stand there. */
export const useThreadSpeaks = (): boolean => useVoice(threads);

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

/** She says a line, with its voice line when it is a `Line`. Calm motion or reduced motion shows it at once.
 *  Resolves when it is typed. `opening`: a stage's own first line, which nobody asked for, so it is not
 *  said over a reply that stands. */
export async function say(line: string | Line, { you, opening }: { you?: string; opening?: boolean } = {}): Promise<void> {
  if (opening && replyStands()) return;
  typing?.abort();
  letGo();
  const ctl = new AbortController();
  typing = ctl;
  const seq = nextSeq();
  const still = motionStilled();
  const { text, spoken } = typeof line === "string" ? { text: line, spoken: "" } : line;
  const where = useHere.getState().id;
  useVoice.setState({ full: text, shown: still ? text.length : 0, you: you ?? null, speaking: !still, doing: "", failed: false, why: "", seq, spoken, where, from: undefined, lost: null });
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
  letGo();
  useVoice.setState({ full: "", shown: 0, you, speaking: true, doing: "", simulated: false, failed: false, why: "", seq: nextSeq(), spoken: "", where, from: undefined, lost: null });
}

export function turnSimulated(on: boolean): void {
  useVoice.setState({ simulated: on });
}

/** Words of the turn not on screen yet: they are drawn once per frame. */
let late = "";
const gathered = perFrame(() => {
  const full = useVoice.getState().full + late;
  late = "";
  useVoice.setState({ full, shown: full.length, doing: "" });
});

/** Another line takes the voice: what still gathers is not put under it. */
function letGo(): void {
  gathered.take();
  late = "";
}

export function turnText(delta: string): void {
  late += delta;
  gathered.ask();
}

export function turnDoing(label: string): void {
  gathered.flush();
  useVoice.setState({ doing: label });
}

/** Her turn ended; `reason` when it stopped, shown verbatim in place of what did not come. */
export function endTurn(reason?: string): void {
  gathered.flush();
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
  gathered.flush();
  const s = useVoice.getState();
  useVoice.setState({ shown: s.full.length, speaking: false });
}

export function resetVoice(): void {
  typing?.abort();
  typing = null;
  letGo();
  held.clear();
  stood.clear();
  fresh = null;
  useThread.setState({ on: false, read: null });
  useVoice.setState({ ...EMPTY });
}
