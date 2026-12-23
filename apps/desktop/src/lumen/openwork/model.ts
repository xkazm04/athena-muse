// What the work view computes from a roadmap, with no screen: the person's order, a priority's goals, and
// what tonight holds at each level of deciding. Pure.

import type { AgentRun, Goal, GoalStatus, NightAutonomy, Priority, Roadmap } from "../../lib/contract";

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

export interface Tonight {
  mode: NightAutonomy;
  /** What runs tonight without a further word: queued goals, and (picks) what she would take. */
  runs: Goal[];
  /** What she proposes and waits on (approves). */
  proposes: Goal[];
}

/** Tonight by the level agreed, at most `max` goals in all. */
export function tonight(plan: Roadmap, max: number): Tonight {
  const goals = inOrder(plan);
  const queued = goals.filter((g) => g.status === "queued").slice(0, max);
  const rest = goals.filter((g) => g.status === "proposed").slice(0, Math.max(0, max - queued.length));
  if (plan.autonomy === "picks") return { mode: "picks", runs: [...queued, ...rest], proposes: [] };
  if (plan.autonomy === "approves") return { mode: "approves", runs: queued, proposes: rest };
  return { mode: "written", runs: queued, proposes: [] };
}

export type GoalAct = "queue" | "unqueue" | "drop" | "restore" | "done" | "reopen" | "requeue" | "run" | "work" | "merge";

/** What the person may do with a goal, by where it stands. A running goal is the run's. */
export const ACTS: Record<GoalStatus, readonly GoalAct[]> = {
  proposed: ["queue", "drop"],
  queued: ["run", "unqueue", "drop"],
  running: [],
  review: ["done", "requeue", "drop"],
  done: ["reopen"],
  failed: ["requeue", "done", "drop"],
  dropped: ["restore"],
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
  done: ["reopen"],
  failed: ["requeue", "done", "drop"],
  dropped: ["restore"],
};

/** The goals planned for today or tonight, in the person's order. */
export const planned = (plan: Roadmap): Goal[] => inOrder(plan).filter((g) => g.status === "queued");

/** The goals with a run waiting for the signature, each with its merge card when one is filed (the newest
 *  run's, `runs` newest first). The daemon moves such a goal only when the card is decided. */
export function waitingRuns(runs: readonly AgentRun[]): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  for (const run of runs) if (run.status === "review" && !out.has(run.goal)) out.set(run.goal, run.card);
  return out;
}

export const AFTER: Record<Exclude<GoalAct, "run" | "work" | "merge">, GoalStatus> = {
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
