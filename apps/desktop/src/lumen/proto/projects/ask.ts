// What is said about a project while the page stands (ADR NEXT-sp): the question goes to her in that project
// (`shell/turn.ts`), and her voice writes the answer down here as it comes. The shell shows words of a project only
// where that project is open, so on this page they stand once: in the talk.

import { create } from "zustand";
import { conversation } from "../../../lib/api";
import { stoodWhole, useVoice, type VoiceState } from "../../shell/words";
import { runTurn } from "../../shell/turn";

export interface Said {
  /** Her voice's number for the reply. */
  n: number;
  asked: string;
  text: string;
  /** What she does at this moment; "" when nothing. */
  doing: string;
  running: boolean;
  /** Why it ended before it was whole. */
  why: string;
  simulated: boolean;
  /** Its stream was lost: reads the kept reply back. */
  lost: (() => void) | null;
}

export const useSaid = create<{ by: Readonly<Record<string, readonly Said[]>> }>()(() => ({ by: {} }));

const put = (id: string, n: number, change: Partial<Said>) =>
  useSaid.setState(({ by }) => ({ by: { ...by, [id]: (by[id] ?? []).map((s) => (s.n === n ? { ...s, ...change } : s)) } }));

/** Her voice as an answer here. `why` is the last line of what she says, and stands on its own. */
const heard = (v: VoiceState): Partial<Said> => ({
  text: v.why && v.full.endsWith(v.why) ? v.full.slice(0, -v.why.length).trimEnd() : v.full,
  doing: v.doing,
  running: v.speaking,
  why: v.why,
  simulated: v.simulated,
  lost: v.lost,
});

/** Asks her `words` in the project `id`; `answers` are her own question's, when the person picked one of its options. */
export async function askIn(id: string, words: string, answers?: Record<string, string>): Promise<void> {
  const turn = runTurn(words, id, answers ? { answers } : {});
  const n = useVoice.getState().seq;
  // one that was not over when the next was asked is read no more: she finishes it in the project
  useSaid.setState(({ by }) => ({ by: { ...by, [id]: [...(by[id] ?? []).map((s) => (s.running ? { ...s, running: false, doing: "" } : s)), { n, asked: words, text: "", doing: "", running: true, why: "", simulated: false, lost: null }] } }));
  const follow = (v: VoiceState) => {
    if (v.seq !== n) return;
    put(id, n, heard(v));
    // it stood whole here, so the project does not say it again when it is opened
    if (!v.speaking && !v.lost && v.full) stoodWhole(n);
  };
  const off = useVoice.subscribe(follow);
  follow(useVoice.getState());
  try {
    await turn;
  } finally {
    const last = useSaid.getState().by[id]?.find((s) => s.n === n);
    // another line took her voice meanwhile: the rest of this one is in the project's conversation
    if (last?.running) await readBack(id, n, words);
    // a reply that was lost comes back in her voice, so that is followed until the next question
    if (!last?.lost) off();
  }
}

async function readBack(id: string, n: number, words: string): Promise<void> {
  try {
    const turns = await conversation(id);
    const at = turns.map((x) => x.role === "person" && x.text === words).lastIndexOf(true);
    const reply = at < 0 ? undefined : turns.slice(at + 1).find((x) => x.role === "athena");
    if (reply) return put(id, n, { text: reply.text, running: false, doing: "", why: "" });
  } catch {
    // what came stands
  }
  put(id, n, { running: false, doing: "" });
}

export function resetSaid(): void {
  useSaid.setState({ by: {} });
}
