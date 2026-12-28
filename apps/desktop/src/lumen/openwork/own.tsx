// An open-ended project kept from a need (LIFECYCLE.md, 1 and 6): it has no folder, so nothing in it runs.
// Its roadmap is the person's: she drafts the first one from what was said, the person orders the
// priorities, plans goals for today or tonight, and works them alone or with her in a chat. Beside it,
// the answer it was kept with, and the way to the whole page.

import { useCallback, useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { Goal, Roadmap, SpaceSummary } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { useKeptPanel } from "../needs/kept";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import type { HeadSpec } from "../shell/state";
import { runTurn } from "../shell/turn";
import type { PanelDef } from "../shell/types";
import { usePlans, useRoadmap, type RoadmapHandle } from "./data";
import { planned, undropped, withStatus } from "./model";
import { RoadmapBody } from "./roadmap";
import { useSwarmPanel } from "./swarm";
import { withTheWay } from "./view";
import "./openwork.css";

/** What she is asked when the person works a goal with her: the goal and its "done when". */
export const workWords = (goal: Goal): string => t("openwork.own.workAsk", { title: goal.title, done: goal.done_when });

export function OwnWork({ project }: { project: SpaceSummary }) {
  const closed = project.phase === "closed";
  const handle = useRoadmap(project.id, project.updated);
  const plan = handle.load.state === "ready" ? handle.load.data : null;
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState("");
  const problem = handle.refusal || refused;
  const kept = withTheWay(useKeptPanel(project), project, true);

  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [project.name, t("openwork.kicker")],
      title: project.name,
      tools: (
        <span className="ow-tools">
          {problem ? (
            <span className="lm-chip lm-chip--warn" role="alert" title={problem}>
              {t("openwork.saveFailed", { reason: problem })}
            </span>
          ) : null}
          {plan?.simulated ? (
            <span className="lm-chip" title={t("openwork.own.simulated.title")}>
              {t("openwork.simulated")}
            </span>
          ) : null}
          {closed ? <span className="lm-chip">{t("openwork.closed")}</span> : null}
        </span>
      ),
    }),
    [project.name, problem, plan?.simulated, closed],
  );
  useStageHead(head);
  usePrompts(null);

  const { reload } = handle;
  const draft = useCallback(async () => {
    setRefused("");
    setAsking(true);
    try {
      await api.draftRoadmap(project.id);
    } catch (e) {
      setRefused(reasonOf(e, t("openwork.own.draftProblem")));
    } finally {
      setAsking(false);
      reload();
    }
  }, [project.id, reload]);
  const work = useCallback((goal: Goal) => void runTurn(workWords(goal), project.id), [project.id]);

  const roadmap: PanelDef = {
    id: "roadmap",
    title: t("openwork.roadmap.title"),
    sub: plan?.priorities.length ? t("openwork.roadmap.sub", { n: undropped(plan.goals).length }) : undefined,
    span: kept ? 6 : 8,
    rows: 2,
    ...roadmapState(handle, plan, asking, draft),
    body: plan && !plan.drafting ? <OwnRoadmap plan={plan} handle={handle} closed={closed} asking={asking} onDraft={draft} onWork={work} /> : undefined,
    more: plan
      ? () => (
          <div className="ow-stack">
            <p className="ow-line">{t("openwork.own.about")}</p>
            <p className="ow-meta">{t("openwork.roadmap.noFolder")}</p>
          </div>
        )
      : undefined,
  };

  const planPanel: PanelDef = {
    id: "plan",
    title: t("openwork.own.plan.title"),
    sub: t("openwork.own.plan.sub"),
    span: kept ? 3 : 4,
    ...(plan ? { state: "ready" as const } : roadmapState(handle, plan, asking, draft)),
    body: plan ? <PlanBody plan={plan} handle={handle} closed={closed} onWork={work} /> : undefined,
  };

  // what several agents look up side by side: asked and followed under the plan, read in a panel of its own
  const [plansLoad] = usePlans();
  const swarm = useSwarmPanel({ project, plan, closed, settings: plansLoad.state === "ready" ? plansLoad.data.settings : undefined });
  const questions: PanelDef[] = swarm.questions ? [{ ...swarm.questions, span: kept ? 3 : 4 }, swarm.panel] : [];

  const panels = kept ? [roadmap, planPanel, { ...kept, id: "kept-answer", span: 3, rows: 2 }, ...questions] : [roadmap, planPanel, ...questions];
  return <PanelGrid panels={panels} label={t("openwork.own.panels")} rows={2} />;
}

/** The roadmap panel while it is read, drafted, refused or empty. */
function roadmapState(handle: RoadmapHandle, plan: Roadmap | null, asking: boolean, draft: () => void): Pick<PanelDef, "state" | "problem" | "retry" | "wait"> {
  if (handle.load.state === "reading") return { state: "loading", wait: t("openwork.roadmap.reading") };
  if (handle.load.state === "problem") return { state: "error", problem: handle.load.reason, retry: handle.reload };
  if (plan?.drafting || asking) return { state: "loading", wait: t("openwork.own.drafting") };
  if (plan?.draft_problem && !plan.priorities.length) return { state: "error", problem: said(plan.draft_problem, plan.draft_problem_code), retry: draft };
  return { state: "ready" };
}

function OwnRoadmap({
  plan,
  handle,
  closed,
  asking,
  onDraft,
  onWork,
}: {
  plan: Roadmap;
  handle: RoadmapHandle;
  closed: boolean;
  asking: boolean;
  onDraft: () => void;
  onWork: (goal: Goal) => void;
}) {
  return (
    <div className="ow-stack">
      {!plan.priorities.length ? (
        <div className="ow-stack">
          <p className="ow-none">{t("openwork.own.empty")}</p>
          {closed ? null : (
            <button type="button" className="ow-mini" disabled={asking} onClick={onDraft}>
              {t("openwork.own.draft")}
            </button>
          )}
        </div>
      ) : null}
      <RoadmapBody plan={plan} handle={handle} closed={closed} canRun={false} onRun={() => undefined} own={{ onWork }} />
    </div>
  );
}

/** Today and tonight: the goals the person planned, in their order, each to work on with her or mark done. */
function PlanBody({ plan, handle, closed, onWork }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean; onWork: (goal: Goal) => void }) {
  const goals = planned(plan);
  const priorityOf = (g: Goal) => plan.priorities.find((p) => p.id === g.priority)?.title ?? "";
  const done = (g: Goal) => void handle.save({ goals: withStatus(plan.goals, new Set([g.id]), "done") }, true);
  return (
    <div className="ow-stack">
      <p className="ow-line">{t("openwork.own.plan.line")}</p>
      {goals.length ? (
        <ul className="ow-list ow-today">
          {goals.map((g) => (
            <li key={g.id}>
              <span dir="auto">{g.title}</span>
              <small dir="auto">{priorityOf(g)}</small>
              <small>
                {t("openwork.roadmap.doneWhen")}: <bdi>{g.done_when}</bdi>
              </small>
              {closed ? null : (
                <span className="ow-acts">
                  <button type="button" className="ow-mini" onClick={() => onWork(g)}>
                    {t("openwork.own.act.work")}
                  </button>
                  <button type="button" className="ow-mini" disabled={handle.saving} onClick={() => done(g)}>
                    {t("openwork.act.done")}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ow-none">{plan.priorities.length ? t("openwork.own.plan.none") : t("openwork.own.plan.noRoadmap")}</p>
      )}
      <p className="ow-meta">{t("openwork.own.plan.nobody")}</p>
    </div>
  );
}
