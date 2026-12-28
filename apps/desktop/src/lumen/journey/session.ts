// The build-up on screen (ADR 0080): one session at a time, read from the daemon and changed only
// through its routes. A route the engine track has not built yet answers 501 `not_built`, and the stage
// then says so, with the reason, instead of failing (ADR 0092). An engine that cannot read stops the
// build-up with its reason; the window never switches engine for the person (ADR 0032).

import { create } from "zustand";
import * as api from "../../lib/api";
import type { BuildUp, BuildUpEvent, BuildUpFolderBody, BuildUpSayBody, KindPayload, Profile, Question } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { lumenRoute, toHash } from "../../main/route";
import { reasonOf, useMain } from "../../main/store";
import { talks } from "../interview/steps";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { beginTurn, endTurn, turnSimulated, turnText, useVoice } from "../shell/words";

export type SessionStatus = "idle" | "loading" | "ready" | "problem" | "planned";

export interface SessionState {
  id: string | null;
  buildup: BuildUp | null;
  status: SessionStatus;
  /** Why it could not be read, verbatim. */
  problem: string;
  /** Why a route is not built yet, verbatim from the daemon's 501. */
  planned: string;
  /** Her reading streams (`say`). */
  reading: boolean;
  /** She stopped reading: the engine cannot run, or the stream broke. Verbatim. */
  stopped: string;
  /** The stop came from the engine itself (fail-closed): the way out is Settings. */
  engineStopped: boolean;
  /** A question being answered; the card waits. */
  busy: string | null;
  /** The last change could not be made, verbatim; the card shows it with its question. */
  failed: { question: string | null; reason: string; planned: boolean } | null;
}

const IDLE: SessionState = {
  id: null,
  buildup: null,
  status: "idle",
  problem: "",
  planned: "",
  reading: false,
  stopped: "",
  engineStopped: false,
  busy: null,
  failed: null,
};

export const useSession = create<SessionState>()(() => ({ ...IDLE }));

let reader: AbortController | null = null;

let moving: ReturnType<typeof setTimeout> | undefined;
/** How long a signed build-up stays on screen before its project opens. */
const SIGNED_MS = 700;

/** Opens the project a build-up was signed into once its signature has been seen, unless the person went
 *  somewhere else meanwhile: a page they chose is never taken from them. */
export function openSigned(id: string, open: () => void): void {
  const at = useMain.getState().route;
  // the build-up's own address gives way to its project's Build-up phase the moment it is signed
  const still = new Set([toHash(at), toHash(lumenRoute(id, "build"))]);
  clearTimeout(moving);
  moving = setTimeout(() => {
    if (still.has(toHash(useMain.getState().route))) open();
  }, SIGNED_MS);
}

export function resetSession(): void {
  clearTimeout(moving);
  reader?.abort();
  reader = null;
  useSession.setState({ ...IDLE });
}

const unreachable = () => t("journey.unreachable");

/** A newer revision of the same build-up wins; an older one (a slow answer) is ignored. */
function take(b: BuildUp): void {
  const s = useSession.getState();
  if (s.id && b.id !== s.id) return;
  if (s.buildup && s.buildup.id === b.id && b.rev < s.buildup.rev) return;
  useSession.setState({ id: b.id, buildup: b, status: "ready", stopped: b.stopped ?? (s.reading ? s.stopped : ""), engineStopped: b.stopped ? s.engineStopped : false });
}

/** Nothing was found in the request yet, and she does not wait to hear where its software is built. */
const waitsToBeRead = (b: BuildUp): boolean => !b.plan && !b.place && b.state === "reading" && !b.stopped;

/** Opens a build-up by id; one that has not been read yet is read. */
export async function openBuildUp(id: string): Promise<void> {
  const s = useSession.getState();
  if (s.id === id && (s.status === "ready" || s.status === "loading")) return;
  reader?.abort();
  useSession.setState({ ...IDLE, id, status: "loading" });
  try {
    const b = await api.buildUp(id);
    if (useSession.getState().id !== id) return;
    take(b);
    if (waitsToBeRead(b)) void readBuildUp();
  } catch (e) {
    if (useSession.getState().id !== id) return;
    if (api.isNotBuilt(e)) useSession.setState({ status: "planned", planned: e.reason });
    else useSession.setState({ status: "problem", problem: reasonOf(e, unreachable()) });
  }
}

/** Reads the build-up on screen again (its signature went stale). */
export async function refreshBuildUp(): Promise<void> {
  const id = useSession.getState().id;
  if (!id) return;
  try {
    take(await api.buildUp(id));
  } catch {
    // the next change reads it again
  }
}

/** Starts a build-up from the sentence (`grows` names a project to grow, `reuses` a playbook to repeat);
 *  answers the new build-up. */
export async function startBuildUp(sentence: string, grows?: string, reuses?: string): Promise<BuildUp> {
  const b = await api.startBuildUp({ sentence, ...(grows ? { grows } : {}), ...(reuses ? { reuses } : {}) });
  reader?.abort();
  useSession.setState({ ...IDLE, id: b.id, buildup: b, status: "ready" });
  return b;
}

/**
 * Her reading, streamed into her voice: with no body she reads the sentence (again, after a stop);
 * with `question` and `text`, the person's own words as that answer; with `text` alone, words about the
 * request as a whole (a correction of how she read it). Events of another turn, or out of order, are refused.
 */
/** What `say` reads: own words for a question, words about the request, or a corrected profile (the engine
 *  track's addition to ADR 0080: `BuildUpSayBody.profile` re-plans and keeps the answers that still fit). */
export type SayBody = BuildUpSayBody & { profile?: Profile };

export async function readBuildUp(body: SayBody = {}, you?: string): Promise<void> {
  const { id, buildup } = useSession.getState();
  if (!id) return;
  // a talk shows her words itself (interview/): what she says is in the build-up that comes
  const quiet = talks(buildup);
  reader?.abort();
  const ctl = new AbortController();
  reader = ctl;
  let turnId: string | null = null;
  let lastSeq = 0;
  let spoke = false;
  useSession.setState({ reading: true, stopped: "", engineStopped: false, failed: null, busy: body.question ?? null });
  const accept = (e: BuildUpEvent): boolean => {
    if (ctl.signal.aborted) return false;
    if (e.type === "start") turnId = e.turn_id;
    else if (turnId && e.turn_id && e.turn_id !== turnId) return false;
    if (typeof e.seq === "number") {
      if (e.seq <= lastSeq) return false;
      lastSeq = e.seq;
    }
    return true;
  };
  try {
    await api.buildUpSay(
      id,
      body,
      (e) => {
        if (!accept(e)) return;
        switch (e.type) {
          case "start":
            if (quiet) break;
            beginTurn(you ?? "");
            turnSimulated(e.simulated);
            spoke = true;
            break;
          case "text":
            if (quiet) break;
            if (!spoke) beginTurn(you ?? "");
            spoke = true;
            turnText(e.delta);
            break;
          case "buildup":
            take(e.buildup);
            break;
          case "error": {
            const engine = e.error === "engine_unavailable";
            const reason = said(e.reason, e.reason_code);
            useSession.setState({ stopped: reason, engineStopped: engine });
            if (spoke) endTurn(reason);
            break;
          }
          case "done":
            if (spoke) endTurn();
            break;
        }
      },
      ctl.signal,
    );
    if (!ctl.signal.aborted && spoke && useVoice.getState().speaking) endTurn();
  } catch (e) {
    if (ctl.signal.aborted) return;
    if (spoke) endTurn();
    if (api.isNotBuilt(e)) useSession.setState(body.question ? { failed: { question: body.question, reason: e.reason, planned: true } } : { planned: e.reason });
    else if (e instanceof DaemonError && e.error === "space_busy" && !Object.keys(body).length) await whenRead(ctl);
    else {
      const engine = e instanceof DaemonError && e.error === "engine_unavailable";
      const reason = reasonOf(e, unreachable());
      if (body.question) useSession.setState({ failed: { question: body.question, reason, planned: false } });
      else useSession.setState({ stopped: reason, engineStopped: engine });
    }
  } finally {
    if (reader === ctl) {
      reader = null;
      useSession.setState({ reading: false, busy: null });
    }
  }
}

/** How often a reading begun before is looked at again. */
const READING_MS = 2000;

/** She reads the request already, for a page that was left: what she finds is taken when it is there. One
 *  that nobody reads after all (the app closed on it) is read now. */
async function whenRead(ctl: AbortController): Promise<void> {
  await new Promise((go) => setTimeout(go, READING_MS));
  if (ctl.signal.aborted) return;
  await refreshBuildUp();
  const b = useSession.getState().buildup;
  if (!ctl.signal.aborted && b && waitsToBeRead(b)) await readBuildUp();
}

/** One change through one route; the build-up it answers replaces the one on screen. */
async function change(question: string | null, run: (id: string) => Promise<BuildUp>): Promise<BuildUp | null> {
  const id = useSession.getState().id;
  if (!id) return null;
  useSession.setState({ busy: question ?? "*", failed: null });
  try {
    const b = await run(id);
    take(b);
    return b;
  } catch (e) {
    if (api.isNotBuilt(e)) useSession.setState({ failed: { question, reason: e.reason, planned: true } });
    else useSession.setState({ failed: { question, reason: reasonOf(e, unreachable()), planned: false } });
    return null;
  } finally {
    useSession.setState({ busy: null });
  }
}

export const answerQuestion = (q: Question, values: string[], payload?: KindPayload) =>
  change(q.id, (id) => api.answerBuildUp(id, q.id, payload ? { values, payload } : { values }));
export const decideFor = (q: Question) => change(q.id, (id) => api.decideForMe(id, q.id));
export const assumeFor = (q: Question) => change(q.id, (id) => api.notSureYet(id, q.id));
export const decideRest = () => change(null, (id) => api.decideTheRest(id));

/** Says where the software is built (ADR 0104), and she reads on; true once it is taken. An idea that has
 *  its questions already only gets another name or folder. */
export async function placeSoftware(body: BuildUpFolderBody): Promise<boolean> {
  const placed = await change(null, (id) => api.placeBuildUp(id, body));
  if (placed && !placed.plan) void readBuildUp();
  return !!placed;
}

/** Clears what the last change said went wrong. */
export function dismissFailure(): void {
  useSession.setState({ failed: null });
}

/** How a build-up's question is named to those who may be asked about it (docs/features/consult.md). */
export const consultRef = (id: string, question: string): string => `${id}:${question}`;
