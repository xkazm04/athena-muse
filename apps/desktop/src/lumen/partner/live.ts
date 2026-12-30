// Her reply in the conversation outside any project while it is written, in the parts it is made of: what the
// thread on Home draws until the conversation keeps it. `shell/turn.ts` reads the stream and writes here; the
// reply is kept whatever page stands, so coming back to Home finds it where it is.

import { create } from "zustand";
import { addPart, type LivePart } from "../../athena/store";
import type { BeginPart, ErrorWord, Focus, HandedPart, NudgePart, OpeningPart, TurnEvent, TurnPart } from "../../lib/contract";
import type { TurnWords } from "../shell/words";

/** A part only this conversation has. */
export type OwnPart = BeginPart | OpeningPart | NudgePart | HandedPart;
/** One piece of what she said here, in the order it came. */
export type TalkPart = LivePart | OwnPart;

export const isOwn = (p: { kind: string }): p is OwnPart => p.kind === "begin" || p.kind === "opening" || p.kind === "nudge" || p.kind === "handed";

/** The next part after those there are: the window's one reducer, and this conversation's own parts as they
 *  stand. A turn offers one thing to begin, the last it named. */
export function addTalk(parts: readonly TalkPart[], p: TurnPart): TalkPart[] {
  if (p.kind === "begin") return [...parts.filter((x) => x.kind !== "begin"), p];
  if (isOwn(p)) return [...parts, p];
  // the reducer reads the last part only, to go on with a run of words
  return addPart(parts as LivePart[], p);
}

/** One question of the person's and her reply as far as it came. */
export interface Talk {
  /** A new number per question. */
  n: number;
  /** Her voice's number for the same reply (shell/words.ts). */
  voice: number;
  /** The person's words as they were sent. */
  asked: string;
  /** Her reply's id, from the stream's `start`; the conversation keeps it under the same one. */
  turnId: string | null;
  parts: TalkPart[];
  /** What she takes it to be about; absent until she said, and when she was not sure. */
  focus?: Focus;
  simulated: boolean;
  running: boolean;
  /** Why it ended before it was whole, "" when it did not. */
  why: string;
  /** The person stopped it, which is no failure. */
  byYou: boolean;
  /** The daemon's word for a failure. */
  error?: ErrorWord;
  /** And the code of its reason, where that has one. */
  code?: string;
  /** The stream was lost before the reply ended: reads the kept reply back. */
  lost: (() => void) | null;
}

export const useTalk = create<{ talk: Talk | null }>()(() => ({ talk: null }));

let numbered = 0;

/** The stream's events a talk is written from. */
const partOf = (e: TurnEvent): TurnPart | null => {
  switch (e.type) {
    case "text":
      return { kind: "text", text: e.delta };
    case "tool":
      return { kind: "tool", name: e.name, label: e.label, class: e.class, memory: e.memory };
    case "card":
      return { kind: "card", card_id: e.card.id };
    case "blocks":
      return { kind: "blocks", shown: e.shown };
    case "begin":
      return { kind: "begin", what: e.what, text: e.text };
    default:
      return null;
  }
};

/** The person asked something outside any project: her reply is written here from now on, and one still being
 *  written is let go. `voice` is the number her voice has for it. `hear` takes the stream's events; the rest says how it ended, as the voice is told. */
export function talks(asked: string, voice: number): Pick<TurnWords, "end" | "lost" | "kept" | "stopped" | "drop"> & { hear: (e: TurnEvent) => void } {
  const n = ++numbered;
  useTalk.setState({ talk: { n, voice, asked, turnId: null, parts: [], simulated: false, running: true, why: "", byYou: false, lost: null } });
  const put = (change: (talk: Talk) => Partial<Talk>) =>
    useTalk.setState(({ talk }) => (talk?.n === n ? { talk: { ...talk, ...change(talk) } } : {}));
  const over = (why = "", byYou = false) => put(() => ({ running: false, lost: null, why, byYou }));
  return {
    hear: (e) => {
      if (e.type === "start") return put(() => ({ turnId: e.turn_id, simulated: e.simulated }));
      if (e.type === "focus") return put(() => ({ focus: e.focus }));
      if (e.type === "error") return put(() => ({ error: e.error, code: e.reason_code?.code }));
      const part = partOf(e);
      if (part) put((talk) => ({ parts: addTalk(talk.parts, part) }));
    },
    end: (reason) => over(reason),
    stopped: (why) => over(why, true),
    lost: (why, again) => put(() => ({ running: false, why, lost: again })),
    kept: (text, reason, byYou) => {
      put((talk) => ({ parts: talk.parts.length ? talk.parts : addTalk([], { kind: "text", text }) }));
      over(reason, byYou);
    },
    drop: () => useTalk.setState(({ talk }) => (talk?.n === n ? { talk: null } : {})),
  };
}

export function resetTalk(): void {
  useTalk.setState({ talk: null });
}
