// The swarms of a project (docs/concepts/swarms) as this window reads them, and what its screens reckon from
// them: which one stands, how far it is, what each piece used. A swarm is announced as a change of its
// project, so the list is a mirror (lib/mirror.ts) that reads again at every such change, and while agents
// work also every few seconds, because their time and tokens move without one. Pure but for the two hooks.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { Goal, Helping, RunUsed, Swarm, SwarmPiece, Swarms, SwarmStatus, UsageSetting } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { createMirror } from "../../lib/mirror";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import type { Load } from "../places/load";

/** The least time between a read and the next one a reconnect asks for. */
const REREAD_MIN_MS = 5000;
/** How often a swarm at work is looked at again. */
const WORKING_EVERY_MS = 5000;

/** `none`: this version of the daemon has no such route, so nothing is offered. */
export type Mirrored<T> = Load<T> | { state: "none" };

/** A daemon from before a route answers it with a bare 404; one that has it names what it did not find. */
const isNoRoute = (e: unknown): boolean => e instanceof DaemonError && e.status === 404 && e.error !== "unknown_ref";

/** One answer about a project, read again whenever the project changes. `put` shows what a change answered. */
export function useMirrored<T>(id: string, read: () => Promise<T>, fallback: string, on: boolean): { load: Mirrored<T>; reload: () => void; put: (change: (was: T) => T) => void; look: () => void } {
  const [load, setLoad] = useState<Mirrored<T>>({ state: "reading" });
  const how = useRef({ read, fallback });
  how.current = { read, fallback };
  const mirror = useMemo(
    () =>
      createMirror<T>({
        read: () => how.current.read(),
        apply: (data) => setLoad({ state: "ready", data }),
        onFail: (e) => {
          if (api.isNotBuilt(e) || isNoRoute(e)) return setLoad({ state: "none" });
          const reason = reasonOf(e, how.current.fallback);
          // what was read stays: a missed look is made good by the next one
          setLoad((l) => (l.state === "ready" ? l : { state: "problem", reason }));
        },
        now: () => Date.now(),
        rereadMinMs: REREAD_MIN_MS,
        // after events were missed a project that is not in the list yet has no number of its own
        follow: () => (moved) => useMain.subscribe((s, was) => (s.spaceRevs[id] !== was.spaceRevs[id] || s.bothRevs[id] !== was.bothRevs[id] || s.resynced !== was.resynced) && moved()),
      }),
    [id],
  );
  useEffect(() => {
    if (!on) return;
    const stop = mirror.hold();
    return () => {
      stop();
      mirror.reset();
    };
  }, [mirror, on]);
  const reload = useCallback(() => void mirror.refresh(), [mirror]);
  const look = useCallback(() => mirror.nudge(), [mirror]);
  const put = useCallback((change: (was: T) => T) => setLoad((l) => (l.state === "ready" ? { state: "ready", data: change(l.data) } : l)), []);
  return { load, reload, put, look };
}

const MOVES: ReadonlySet<SwarmStatus> = new Set(["drafting", "working", "asking", "finishing"]);

export interface SwarmsHandle {
  load: Mirrored<Swarms>;
  reload: () => void;
  /** A swarm as a change answered it, in its place at once, and the list read again after it. */
  took: (swarm: Swarm) => void;
}

/** The swarms of a project; `on` false (nobody can start one from here) reads nothing. */
export function useSwarms(id: string, on: boolean): SwarmsHandle {
  const { load, reload, put, look } = useMirrored<Swarms>(id, () => api.swarms(id), t("swarm.problem"), on);
  const moves = load.state === "ready" && load.data.swarms.some((s) => MOVES.has(s.status));
  useEffect(() => {
    if (!moves) return;
    // an interval, so a look that failed is followed by the next one
    const timer = setInterval(look, WORKING_EVERY_MS);
    return () => clearInterval(timer);
  }, [moves, look]);
  const took = useCallback(
    (swarm: Swarm) => {
      put((was) => ({ ...was, swarms: was.swarms.some((s) => s.id === swarm.id) ? was.swarms.map((s) => (s.id === swarm.id ? swarm : s)) : [swarm, ...was.swarms] }));
      reload();
    },
    [put, reload],
  );
  return { load, reload, took };
}

/** Which paired computers this one works for, on a project. */
export function useHelping(id: string): { load: Mirrored<Helping>; reload: () => void; put: (answer: Helping) => void } {
  const { load, reload, put } = useMirrored<Helping>(id, () => api.helping(id), t("swarm.help.problem"), true);
  return { load, reload, put: useCallback((answer: Helping) => put(() => answer), [put]) };
}

// ---------- which one ----------

const OVER: ReadonlySet<SwarmStatus> = new Set(["handed_over", "stopped", "failed"]);

/** It drafts, waits, works or asks: nothing about it is settled yet. */
export const going = (s: Swarm): boolean => !OVER.has(s.status);

/** It was signed and has not ended: there is something to stop. */
export const stoppable = (s: Swarm): boolean => going(s) && s.status !== "drafting" && s.status !== "to_sign";

/** The newest swarm of a goal, one that still goes before any that is over (`swarms` newest first). */
export function swarmOf(swarms: readonly Swarm[], goal: Goal): Swarm | undefined {
  const mine = swarms.filter((s) => s.goal === goal.id);
  return mine.find(going) ?? mine[0];
}

/** The one the panel shows: the one picked, else the one that goes, else the newest. */
export const shownOf = (swarms: readonly Swarm[], picked: string | null): Swarm | undefined => swarms.find((s) => s.id === picked) ?? swarms.find(going) ?? swarms[0];

// ---------- how far it is ----------

/** It answers a question: nothing in it is built, tested or merged. */
export const looksUp = (s: Swarm): boolean => s.pieces.length > 0 && s.pieces.every((p) => p.kind === "look_up");

/** What still counts: a dropped piece is told on its own. */
export const kept = (s: Swarm): SwarmPiece[] => s.pieces.filter((p) => p.status !== "dropped");
export const isIn = (p: SwarmPiece): boolean => p.status === "joined";
export const atWork = (p: SwarmPiece): boolean => p.status === "working" || p.status === "judging";
export const pieceNamed = (s: Swarm, id: string): SwarmPiece | undefined => s.pieces.find((p) => p.id === id);

/** What of the plan is delivered: the tests are written for a piece, never for themselves. */
export const accepted = (s: Swarm): SwarmPiece[] => s.pieces.filter((p) => isIn(p) && p.kind !== "yardstick");

export const tokensOf = (used: RunUsed): number => used.input_tokens + used.output_tokens;

/** What a piece's tries used together. `whole` is false while one of those that ended did not say. */
export function pieceUse(p: SwarmPiece): { tokens: number; whole: boolean } | null {
  const said = p.tries.flatMap((x) => (x.used ? [tokensOf(x.used)] : []));
  if (!said.length) return null;
  return { tokens: said.reduce((a, b) => a + b, 0), whole: !p.tries.some((x) => x.ended && !x.used) };
}

// ---------- changing the plan ----------

/** The plan without a piece: what waited for it waits for what it waited for, and a chapter it leaves empty goes. */
export function withoutPiece(s: Swarm, id: string): Pick<Swarm, "pieces" | "chapters"> {
  const gone = pieceNamed(s, id);
  const pieces = s.pieces
    .filter((p) => p.id !== id)
    .map((p) => (p.after.includes(id) ? { ...p, after: [...new Set(p.after.flatMap((a) => (a === id ? (gone?.after ?? []) : [a])))] } : p));
  return { pieces, chapters: s.chapters.filter((c) => c.id !== gone?.chapter || pieces.some((p) => p.chapter === c.id)) };
}

export type LimitKey = "workers" | "tokens_max" | "minutes_max" | "tries_max";
export interface Range {
  min: number;
  max: number;
}

export const MILLION = 1_000_000;

/**
 * Between what a limit may be set, from the ranges of the daemon's own settings; undefined while they are not
 * read. Tokens are counted in millions, as their setting is. Tries have a setting for one piece only: a whole
 * plan needs one for each agent it names, and at most that setting's most for each.
 */
export function rangeOf(key: LimitKey, s: Swarm, settings: readonly UsageSetting[] | undefined): Range | undefined {
  const of = (name: string): Range | undefined => {
    const found = settings?.find((x) => x.key === name);
    return found?.min === undefined || found.max === undefined ? undefined : { min: found.min, max: found.max };
  };
  if (key === "workers") return of("swarm_workers");
  if (key === "tokens_max") return of("swarm_tokens_max");
  if (key === "minutes_max") return of("swarm_minutes_max");
  const each = of("swarm_tries");
  const agents = Math.max(1, kept(s).reduce((n, p) => n + p.attempts, 0));
  return each && { min: agents, max: agents * each.max };
}
