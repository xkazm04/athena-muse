// What the work view computes from a roadmap, with no screen: the person's order, a priority's goals and
// what may be done with each. What a night holds is the daemon's to say (`AgentRuns.tonight`). Pure.

import type { AgentRun, BothDevice, ElsewhereRun, Goal, GoalStatus, Priority, Roadmap } from "../../lib/contract";

/** `list` with the item at `from` moved to `to`; the same list when it would not move. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const at = Math.max(0, Math.min(list.length - 1, to));
  if (from < 0 || from >= list.length || at === from) return list as T[];
  const out = [...list];
  const [item] = out.splice(from, 1);
  out.splice(at, 0, item!);
  return out;
}

export const goalsOf = (plan: Roadmap, priority: Priority): Goal[] => plan.goals.filter((g) => g.priority === priority.id);

/** Every goal, the first priority's first. */
export function inOrder(plan: Roadmap): Goal[] {
  return plan.priorities.flatMap((p) => goalsOf(plan, p));
}

/** The goals that still count: a dropped one is off the roadmap, as the daemon counts them (ADR 0106). */
export const undropped = (goals: readonly Goal[]): Goal[] => goals.filter((g) => g.status !== "dropped");

export type GoalAct = "queue" | "unqueue" | "drop" | "restore" | "done" | "reopen" | "requeue" | "run" | "work" | "merge" | "continue" | "startover" | "remove";

/** What the person may do with a goal, by where it stands. A running goal is the run's. */
export const ACTS: Record<GoalStatus, readonly GoalAct[]> = {
  proposed: ["queue", "drop"],
  queued: ["run", "unqueue", "drop"],
  running: [],
  review: ["done", "requeue", "drop"],
  done: ["reopen", "remove"],
  failed: ["requeue", "done", "drop"],
  dropped: ["restore", "remove"],
};

/**
 * A project with no folder (kept from a need): its goals are the person's. Queued reads as planned for today
 * or tonight; a planned goal is worked by the person or with her in a chat, never by an agent.
 */
export const OWN_ACTS: Record<GoalStatus, readonly GoalAct[]> = {
  proposed: ["queue", "done", "drop"],
  queued: ["work", "done", "unqueue", "drop"],
  running: [],
  review: ["done", "requeue", "drop"],
  done: ["reopen", "remove"],
  failed: ["requeue", "done", "drop"],
  dropped: ["restore", "remove"],
};

/** The goals planned for today or tonight, in the person's order. */
export const planned = (plan: Roadmap): Goal[] => inOrder(plan).filter((g) => g.status === "queued");

/** The goals with a run waiting for the signature, each with its merge card when one is filed (the newest
 *  run's, `runs` newest first). The daemon moves such a goal only when the card is decided. */
export function waitingRuns(runs: readonly AgentRun[]): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  for (const run of runs) if (run.status === "review" && !out.has(run.goal)) out.set(run.goal, run.merging ? undefined : run.card);
  return out;
}

/** What a press on the project's own page led to (front/FrontStage.tsx): the work view opens it. A new object each time. */
export interface Led {
  kind: "run" | "goal";
  id: string;
}

/** How a run stands for the person, in the order they read them: what needs them, what is worked on, what Athena goes on with
 *  herself, what came to nothing, what is in. */
export type Stands = "yours" | "running" | "hers" | "failed" | "done";
export const STANDS: readonly Stands[] = ["yours", "running", "hers", "failed", "done"];

/** Whether a waiting piece needs the person is the daemon's to say (`needs_you`), as it says it to the project's own page and to
 *  an app. One made on another computer (`there`) is signed over there. */
export function standsOf(run: AgentRun, there = false): Stands {
  if (run.status === "running" || run.merging) return "running";
  if (run.status === "review") return run.needs_you && !there ? "yours" : "hers";
  return run.status === "done" ? "done" : "failed";
}

/** Where another computer's run holds a goal, and whether it still works or waits for the signature there. */
export interface Held {
  name: string;
  status: "running" | "review";
}

/** The goals a run on another computer holds (its newest one there, `runs` newest first). `devices` are the computers that
 *  have the project now: one that keeps its copy for itself holds nothing. Undefined while that is not read. */
export function heldElsewhere(runs: readonly ElsewhereRun[], devices?: readonly BothDevice[]): Map<string, Held> {
  const out = new Map<string, Held>();
  const seen = new Set<string>();
  for (const { device, device_name: name, run } of runs) {
    const its = `${device} ${run.goal}`;
    if (seen.has(its) || (devices && !devices.some((d) => d.device === device))) continue;
    seen.add(its);
    if ((run.status === "running" || run.status === "review") && !out.has(run.goal)) out.set(run.goal, { name, status: run.status });
  }
  return out;
}

/** For each goal, the run whose branch holds work a new run can go on from (the daemon's `kept`). */
export function keptRuns(runs: readonly AgentRun[]): Map<string, string> {
  return new Map(runs.filter((r) => r.kept).map((r) => [r.goal, r.id]));
}

/** Where there is work to go on from, the two ways to queue the goal stand in the place of the one. */
export const withKept = (acts: readonly GoalAct[]): GoalAct[] => acts.flatMap((a) => (a === "queue" || a === "requeue" ? ["continue", "startover"] : [a]));

/** The goal queued: to go on from `run`'s work, or (without one) to start over. */
export const queuedFrom = (goals: readonly Goal[], id: string, run?: string): Goal[] =>
  goals.map((g) => {
    if (g.id !== id) return g;
    const next: Goal = { ...g, status: "queued" };
    delete next.continues;
    return run ? { ...next, continues: run } : next;
  });

export const AFTER: Record<Exclude<GoalAct, "run" | "work" | "merge" | "continue" | "startover" | "remove">, GoalStatus> = {
  queue: "queued",
  unqueue: "proposed",
  drop: "dropped",
  restore: "proposed",
  done: "done",
  reopen: "proposed",
  requeue: "queued",
};

export const withStatus = (goals: readonly Goal[], ids: ReadonlySet<string>, status: GoalStatus): Goal[] =>
  goals.map((g) => (ids.has(g.id) ? { ...g, status } : g));

/** Whether a run could start at all: contained, or the person turned unsandboxed runs on. */
export const mayRun = (plan: Roadmap): boolean => plan.containment === "sandbox" || plan.unsandboxed_agreed;

/** Whether an agent may work without a sandbox here: all of them by the one consent, or in a sandboxed project the one that
 *  no sandbox can hold, by its own (ADR 0215). */
export const bare = (plan: Roadmap): boolean => (plan.containment === "sandbox" ? !!plan.open_agents && plan.agents.includes("claude_code") : plan.unsandboxed_agreed);
