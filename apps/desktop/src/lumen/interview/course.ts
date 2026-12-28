// The talk of a build-up, step by step: an answer goes to the daemon, and what the daemon asks next is the next step.
// The talk itself is kept there, so whoever comes back finds the same question and is asked nothing twice.

import { useMemo, useRef } from "react";
import type { BuildUp, Question } from "../../lib/contract";
import { answerQuestion, assumeFor, decideFor, readBuildUp, useSession } from "../journey/session";
import type { Next, Step, Turn } from "../talk";
import { actOf, openQuestion, stepOf } from "./steps";

/** She did not get further: the talk says so and offers to try again; why stands beside it. */
export class Stopped extends Error {}

const now = () => useSession.getState();

/** The plan, once she has read what they want. */
async function planned(signal: AbortSignal, again: boolean): Promise<BuildUp> {
  if (again && now().stopped) await readBuildUp();
  return new Promise((done, failed) => {
    const look = () => {
      const { buildup: b, reading, stopped, planned: missing, status } = now();
      if (signal.aborted) return end(() => failed(new Stopped()));
      if (stopped || missing || status === "problem") return end(() => failed(new Stopped(stopped || missing)));
      if (b?.plan && !reading) end(() => done(b));
    };
    const off = useSession.subscribe(look);
    const end = (then: () => void) => {
      off();
      signal.removeEventListener("abort", look);
      then();
    };
    signal.addEventListener("abort", look);
    look();
  });
}

async function send(q: Question, given: Turn["given"]): Promise<void> {
  const act = actOf(q, given);
  if (act.do === "pick") await answerQuestion(q, act.values);
  else if (act.do === "decide") await decideFor(q);
  else if (act.do === "assume") await assumeFor(q);
  else await readBuildUp({ question: q.id, text: act.text });
  const { failed, stopped } = now();
  if (failed || stopped) throw new Stopped(failed?.reason ?? stopped);
}

/** `again`: the question they went back to; it is asked first. `asks`: which one is asked now. */
export function useCourse(turns: readonly Turn[], again: string | null, asks: (question: string | null) => void): (turns: readonly Turn[], how: Next) => Promise<Step | null> {
  const told = useRef(asks);
  told.current = asks;
  return useMemo(() => {
    const kept = new Map(turns.map((x) => [x.step.id, x.given]));
    let first = again;
    let tried = false; // what stopped before this talk stood here is said first, and read again when they ask for it
    return async (turns, { signal }) => {
      const last = turns.at(-1);
      const q = last && now().buildup?.plan?.questions.find((x) => x.id === last.step.id);
      if (last && q && kept.get(q.id) !== last.given) {
        told.current(null);
        await send(q, last.given);
        kept.set(q.id, last.given);
      }
      const b = await planned(signal, tried).finally(() => void (tried = true));
      const back = first ? b.plan!.questions.find((x) => x.id === first) : undefined;
      first = null;
      const next = back ?? openQuestion(b);
      told.current(next?.id ?? null);
      return next ? stepOf(b, next, !!back) : null;
    };
    // a course belongs to one talk: a new talk is put up with a new one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
