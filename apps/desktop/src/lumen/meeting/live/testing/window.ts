// What a test puts in the place of the window's workers and of the microphone: nothing runs and nothing is
// opened, but what was sent is remembered, and the test answers in their name.

import { vi } from "vitest";
import type { Flow, LiveWorker, Piece, SayEnd, SayHow } from "../../types";
import type { WorkerLike } from "../helper";
import type { LiveWindow } from "../live";
import type { FromEars, FromScribe, FromVoice } from "../messages";

/** A message that went to a worker. */
export type Sent = { t: string } & Record<string, unknown>;

export interface StandIn extends WorkerLike {
  got: Sent[];
  ended: boolean;
  /** The worker answers. */
  say(message: FromEars | FromScribe | FromVoice): void;
  /** What it was sent of one kind. */
  of(t: string): Sent[];
}

function standIn(): StandIn {
  const me: StandIn = {
    onmessage: null,
    onerror: null,
    got: [],
    ended: false,
    postMessage: (message) => void me.got.push(message as Sent),
    terminate: () => void (me.ended = true),
    say: (data) => me.onmessage?.({ data } as MessageEvent),
    of: (t) => me.got.filter((m) => m.t === t),
  };
  return me;
}

export function quietWindow() {
  /** The newest worker of each kind, and how often one was made. */
  const workers: Partial<Record<LiveWorker, StandIn>> = {};
  const made: LiveWorker[] = [];
  const mic = {
    /** The person or the computer says no. */
    refuses: null as Error | null,
    open: 0,
    ports: 0,
    hers: 0,
    gone: () => undefined as void,
  };
  const window: LiveWindow = {
    can: () => true,
    worker(which) {
      made.push(which);
      return (workers[which] = standIn());
    },
    async mic(gone) {
      if (mic.refuses) throw mic.refuses;
      mic.open++;
      mic.gone = gone;
      return { sendTo: () => void mic.ports++, hearHer: () => void mic.hers++, close: () => void mic.open-- };
    },
  };
  return { window, made, mic, at: (which: LiveWorker) => workers[which]! };
}

/** What the player was given to say, in pieces. */
interface Flowing {
  pieces: Piece[];
  how: SayHow & { end?: (how: "done" | "cut") => void };
  ended: boolean;
}

/** Her player: she says what the test wants her to say. */
export function herVoice() {
  let line: { id: string; text: string[]; heard: number } | null = null;
  let flow: Flowing | null = null;
  const her = {
    voice: "af_heart" as const,
    lately: [] as string[],
    dips: [] as boolean[],
    get busy() {
      return !!line;
    },
    progress: () => line,
    dip: (on: boolean) => void her.dips.push(on),
    tap: () => ({}) as MediaStream,
    /** She says this, and so many of its words were heard. */
    says(text: string, heard: number, id = "q.need") {
      line = { id, text: text.split(" "), heard };
      her.lately = text.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, "").split(" ");
    },
    falls() {
      line = null;
    },
    flow(how: Flowing["how"]): Flow {
      const mine: Flowing = { pieces: [], how, ended: false };
      flow = mine;
      line = { id: "live", text: [], heard: 0 };
      return {
        add(piece) {
          mine.pieces.push(piece);
          line?.text.push(...piece.text.split(" "));
        },
        end: () => void (mine.ended = true),
        get on() {
          return flow === mine;
        },
      };
    },
    /** What the player was given so far. */
    get flowing() {
      return flow;
    },
    /** The player has come to the end of it. */
    ends(how: SayEnd = "done") {
      const was = flow;
      flow = line = null;
      was?.how.end?.(how as "done" | "cut");
    },
    cut: vi.fn(() => {
      line = null;
      her.ends("cut");
    }),
  };
  return her;
}
