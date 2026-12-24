// The runner: which question of a phase is on screen, and what an answer does. Normally the next question
// not answered yet; Back opens an earlier one; reopening a finished phase reviews each question in order
// with the earlier answer selected (Enter keeps it). A confirmed answer goes to the daemon first when it
// changes Athena (a refusal keeps the question open with the daemon's words), then lands on its part of
// the blueprint at once: the part redraws and pulses, and the next question names what landed.

import { create } from "zustand";
import type { LumenApi } from "../shell/api";
import { line, type Line } from "../voice/lines";
import { reasonOf } from "./daemon";
import type { PhaseDef, StepDef } from "./types";
import { pulse, useWalk, type How, type Json, type SetupPhase } from "./walk";

interface RunState {
  phase: SetupPhase | null;
  /** A question opened with Back, or by a part of the blueprint. */
  forced: string | null;
  /** Reviewing a finished phase from its first question. */
  review: boolean;
  /** The question answered last (review moves on from it). */
  last: string | null;
  busy: boolean;
  /** The daemon's refusal of the last answer, verbatim; "" when none. */
  problem: string;
}

export const useRun = create<RunState>()(() => ({ phase: null, forced: null, review: false, last: null, busy: false, problem: "" }));

/** Counts the runs: an answer that lands after its phase was left, or opened again, moves nothing on. */
let run = 0;

export function startRun(phase: SetupPhase | null, review: boolean): void {
  run += 1;
  useRun.setState({ phase, forced: null, review, last: null, busy: false, problem: "" });
  useWalk.setState({ pv: null, landed: null });
}

// The shell, as the stage last rendered it: phase steps speak and sign through it.
let lumen: LumenApi | null = null;
export function bindLumen(lm: LumenApi | null): void {
  lumen = lm;
}
export function lm(): LumenApi {
  if (!lumen) throw new Error("the setup's runner is used outside its stage");
  return lumen;
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, lumen?.stilled() ? 0 : ms));

/**
 * Her line in the setup: its text shown, its voice line said once speaking is on (voicelines). The setup says
 * nothing any other way, so every line of hers here has a voice line (`setup.test.tsx` holds it to that).
 */
export function speak(said: Line, opts?: { you?: string }): Promise<void> {
  return lm().say(said, opts);
}

export function stepsOf(P: PhaseDef): StepDef[] {
  const a = useWalk.getState().walk.a[P.id];
  return P.steps.filter((s) => !s.when || s.when(a));
}

/** The question on screen; undefined when every one is answered (the phase finishes). */
export function currentStep(P: PhaseDef): StepDef | undefined {
  const { forced, review, last } = useRun.getState();
  const list = stepsOf(P);
  if (forced) {
    const f = list.find((s) => s.id === forced);
    if (f) return f;
  }
  if (review) return last === null ? list[0] : list[list.findIndex((s) => s.id === last) + 1];
  const a = useWalk.getState().walk.a[P.id];
  return list.find((s) => a[s.id] === undefined);
}

export function labelOf(s: StepDef, v: Json | undefined): string {
  if (v === undefined) return "";
  if (s.label) return s.label(v);
  const o = s.opts?.find((x) => x.v === v) ?? (s.matrix ? Object.values(s.matrix.cells).find((x) => x.v === v) : undefined);
  return o ? (o.short ?? o.label) : String(v);
}

/** Confirms an answer: the daemon's part first, then the walk, the blueprint and her line. */
export async function answer(P: PhaseDef, s: StepDef, v: Json, how: How = "you"): Promise<boolean> {
  if (useRun.getState().busy) return false;
  const mine = run;
  useRun.setState({ busy: true, problem: "" });
  useWalk.setState({ pv: null });
  try {
    await s.commit?.(v, how);
  } catch (e) {
    if (run === mine) useRun.setState({ busy: false, problem: reasonOf(e, lm().t("setup.problem.unknown")) });
    return false;
  }
  useWalk.getState().set((w) => {
    const a = w.a[P.id];
    const was = a[s.id];
    a[s.id] = v;
    w.how[P.id][s.id] = how;
    if (was !== undefined && JSON.stringify(was) !== JSON.stringify(v))
      for (const id of s.resets ?? []) {
        delete a[id];
        delete w.how[P.id][id];
        if (P.steps.find((x) => x.id === id)?.kind === "sign") {
          delete w.signed[P.id];
          w.done[P.id] = false;
        }
      }
    for (const x of P.steps)
      if (x.when && !x.when(a) && a[x.id] !== undefined) {
        delete a[x.id];
        delete w.how[P.id][x.id];
      }
  });
  const slot = s.slot ?? null;
  pulse(slot);
  useWalk.setState({ landed: slot ? { slot, label: labelOf(s, v), at: null } : null });
  const said = s.said?.(v);
  if (said) void speak(said);
  await sleep(480);
  if (run !== mine) return true;
  useRun.setState({ forced: null, last: s.id, busy: false });
  if (!currentStep(P)) await finishOrSave(P);
  return true;
}

/** Every question answered: a review saves and returns to the summary; a first pass runs the phase's own end. */
export async function finishOrSave(P: PhaseDef): Promise<void> {
  if (useRun.getState().review) {
    useWalk.getState().set((w) => {
      w.done[P.id] = true;
    });
    const mine = run;
    void speak(line("setup.saved"));
    await sleep(900);
    if (run === mine) lm().goSetup("ready");
    return;
  }
  await P.finish();
}

export async function decideOne(P: PhaseDef, s: StepDef): Promise<void> {
  if (s.decide) {
    const v = await s.decide();
    if (v !== undefined) await answer(P, s, v, "athena");
    return;
  }
  if (s.rec !== undefined) await answer(P, s, s.rec, "athena");
}

export async function decideRest(P: PhaseDef): Promise<void> {
  const mine = run;
  for (let guard = 0; guard < 16; guard++) {
    const s = currentStep(P);
    if (!s || s.noDecide) break;
    const before = s.id;
    await decideOne(P, s);
    if (run !== mine) return;
    if (useRun.getState().problem || currentStep(P)?.id === before) break;
  }
  const s = currentStep(P);
  void speak(!s ? line("setup.decided.all") : s.noDecide ? line("setup.decided.some", { why: s.noDecide }) : line("setup.decided.rest"));
}

export function goBack(to: StepDef): void {
  useRun.setState({ forced: to.id, problem: "" });
  useWalk.setState({ pv: null, landed: null });
}
