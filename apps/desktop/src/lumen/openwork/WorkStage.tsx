// An open-ended project's work view (LIFECYCLE.md, 6 and 7): one screen of panels on the stage. The
// roadmap with the person's priorities, what tonight holds, the runs, what is left of the plans, and how
// she works. Detail opens in place. What no version can do yet is said, never drawn as if it could.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { AgentRun, Goal, SpaceSummary } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { FolderHere } from "../both/Folder";
import { having, useBoth } from "../both/read";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { AwakeLine, NightOffers } from "../standing/Awake";
import { BackstopLine } from "../standing/Backstop";
import { useStanding } from "../standing/state";
import type { HeadSpec } from "../shell/state";
import type { PanelDef, StageProps } from "../shell/types";
import { usePlans, useRoadmap, useRuns, useVersions } from "./data";
import { heldElsewhere, keptRuns, mayRun, undropped, waitingRuns, type Led } from "./model";
import { byDay, HowControls, HowSummary, LastNight, NightControls, PlansBody, RunsOff, TonightBody } from "./panels";
import { OwnWork } from "./own";
import { usePutsIn, viewOf } from "./putsin";
import { RoadmapBody } from "./roadmap";
import { RunsBody } from "./runs";
import { useSwarmPanel } from "./swarm";
import { VERSIONS, VersionList } from "./versions";
import "./openwork.css";

/** More runs than this, and the two long lists take the stage. */
const MANY_RUNS = 4;

/** `ways`: the way to the project's own page, in the head. `led`: the run or goal a press on that page led to. */
export function WorkStage({ project, ways, led }: StageProps & { ways?: ReactNode; led?: Led | null }) {
  if (!project) return null;
  // kept from a need: no folder, so the person's own roadmap and plan, and no run
  return project.kept_turn !== undefined ? <OwnWork key={project.id} project={project} /> : <Work key={project.id} project={project} ways={ways} led={led} />;
}

function Work({ project, ways, led }: { project: SpaceSummary; ways?: ReactNode; led?: Led | null }) {
  const closed = project.phase === "closed";
  const handle = useRoadmap(project.id, project.updated);
  const [runsLoad, reloadRuns] = useRuns(project.id, project.updated);
  const [plansLoad, reloadPlans] = usePlans();
  const [versionsLoad, reloadVersions] = useVersions(project.id, project.updated, !!(handle.load.state === "ready" && handle.load.data.folder));
  const both = useBoth(project.id);
  const puts = usePutsIn(project.id, !!(handle.load.state === "ready" && handle.load.data.folder));
  const [refused, setRefused] = useState("");
  const plan = handle.load.state === "ready" ? handle.load.data : null;
  const problem = handle.refusal || refused;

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
            <span className="lm-chip" title={t("openwork.simulated.title")}>
              {t("openwork.simulated")}
            </span>
          ) : null}
          {closed ? <span className="lm-chip">{t("openwork.closed")}</span> : null}
          {ways}
        </span>
      ),
    }),
    [project.name, problem, plan?.simulated, closed, ways],
  );
  useStageHead(head);
  usePrompts(null);
  useEffect(() => setRefused(""), [project.updated]);

  // what she would run tonight decides whether she stays on, and what is asked before it; whether she may
  // keep the computer awake can change in chat
  const loadStanding = useStanding((s) => s.load);
  const settings = plansLoad.state === "ready" ? plansLoad.data.settings : undefined;
  const awake = settings?.find((s) => s.key === "keep_awake")?.value;
  const scheduled = plan ? [plan.autonomy, plan.containment, plan.unsandboxed_agreed, plan.agents, plan.goals.map((g) => g.status), awake].join() : "";
  useEffect(() => {
    if (scheduled) void loadStanding();
  }, [scheduled, loadStanding]);

  const { reload: reloadRoadmap } = handle;
  const act = useCallback(
    async (doing: Promise<unknown>) => {
      setRefused("");
      try {
        await doing;
      } catch (e) {
        setRefused(api.isNotBuilt(e) ? t("openwork.runs.notBuilt") : reasonOf(e, t("openwork.runs.problem")));
      }
      reloadRuns();
      reloadRoadmap();
    },
    [reloadRuns, reloadRoadmap],
  );
  const onRun = (goal: Goal) => void act(api.startRun(project.id, { goal: goal.id }));
  const onStop = (run: AgentRun) => void act(api.stopRun(run.id));
  const onSet = (key: string, value: number) => act(api.setUsageSetting(key, value).then(reloadPlans));

  // tonight is the daemon's to say: ask again once the roadmap on screen changes
  const seenPlan = useRef(plan);
  useEffect(() => {
    if (seenPlan.current && plan && seenPlan.current !== plan) reloadRuns();
    seenPlan.current = plan;
  }, [plan, reloadRuns]);

  // on another computer of the person too: what its runs hold, and whether this one still lacks the folder
  const shared = both.load.state === "ready" ? both.load.data : null;
  const elsewhere = runsLoad.state === "ready" ? runsLoad.data.elsewhere : [];
  const homeless = !closed && !!plan && shared?.folder_missing ? shared : null;

  const built = runsLoad.state === "ready" && runsLoad.data.built;
  const canRun = built && !closed && !!plan && mayRun(plan) && !!plan.folder;
  const waiting = runsLoad.state === "ready" ? waitingRuns(runsLoad.data.runs) : null;
  const swarm = useSwarmPanel({ project, plan, closed, settings, runs: runsLoad.state === "ready" ? runsLoad.data.runs : null });

  const roadmapState = (): Pick<PanelDef, "state" | "problem" | "retry" | "wait" | "empty"> => {
    if (handle.load.state === "reading") return { state: "loading", wait: t("openwork.roadmap.reading") };
    if (handle.load.state === "problem") return { state: "error", problem: handle.load.reason, retry: reloadRoadmap };
    return { state: handle.load.data.priorities.length ? "ready" : "empty", empty: t("openwork.roadmap.empty") };
  };
  /** A panel drawn from the roadmap alone: it waits, and refuses, with it. */
  const fromPlan = (): Pick<PanelDef, "state" | "problem" | "retry" | "wait"> => (plan ? { state: "ready" } : roadmapState());

  // what agents did is read first once there is more of it than a small panel holds: the two long lists stand side by side, each
  // from top to bottom, and what is set once in a while beside them
  const many = (runsLoad.state === "ready" ? runsLoad.data.runs.length : 0) + elsewhere.length > MANY_RUNS;

  const roadmap: PanelDef = {
    id: "roadmap",
    title: t("openwork.roadmap.title"),
    sub: plan ? t("openwork.roadmap.sub", { n: undropped(plan.goals).length }) : undefined,
    span: many ? 4 : 6,
    rows: many ? 12 : 2,
    ...roadmapState(),
    body: plan ? <RoadmapBody plan={plan} handle={handle} closed={closed} canRun={canRun} onRun={onRun} waiting={waiting} kept={runsLoad.state === "ready" ? keptRuns(runsLoad.data.runs) : undefined} held={heldElsewhere(elsewhere, shared ? having(shared) : undefined)} swarm={swarm.ofGoal} led={led?.kind === "goal" ? led.id : undefined} /> : undefined,
    more: plan
      ? () => (
          <div className="ow-stack">
            <p className="ow-line">{t("openwork.roadmap.about")}</p>
            {plan.folder ? (
              <p className="ow-meta">
                {t("openwork.roadmap.folder")}:{" "}
                <bdi dir="ltr" className="ow-code">
                  {plan.folder}
                </bdi>
              </p>
            ) : (
              <p className="ow-warn">{t("openwork.roadmap.noFolder")}</p>
            )}
          </div>
        )
      : undefined,
  };

  const tonight = runsLoad.state === "ready" && runsLoad.data.built ? (runsLoad.data.tonight ?? { runs: [], proposes: [] }) : null;
  const tonightPanel: PanelDef = {
    id: "tonight",
    title: t(byDay(settings) ? "openwork.tonight.title.day" : "openwork.tonight.title"),
    span: 3,
    rows: many ? 5 : 1,
    ...fromPlan(),
    body: plan ? <TonightBody plan={plan} tonight={tonight} handle={handle} closed={closed} settings={settings} /> : undefined,
    // the night's hours and number, then what keeps the computer and her on, where night work is looked at
    more: plan
      ? () => (
          <div className="ow-stack">
            <NightControls settings={settings} closed={closed} onSet={onSet} />
            <AwakeLine />
            <BackstopLine />
          </div>
        )
      : undefined,
  };

  // what stands between the person and a run, said in the panel they look for one in
  const runs = runsLoad.state === "ready" ? runsLoad.data.runs : [];
  const off = built && !closed && !!plan?.folder && !mayRun(plan);
  const idle = canRun && !plan.goals.some((g) => g.status === "queued" || g.status === "running");
  const note = off ? <RunsOff /> : idle ? <p className="ow-meta">{t("openwork.runs.how")}</p> : null;
  const lastNight = runsLoad.state === "ready" ? runsLoad.data.lastNight : undefined;

  const runsPanel: PanelDef = {
    id: "runs",
    title: t("openwork.runs.title"),
    sub: many ? t("openwork.runs.sub", { n: runs.length + elsewhere.length }) : undefined,
    span: many ? 5 : 3,
    rows: many ? 12 : 1,
    ...(runsLoad.state === "reading"
      ? { state: "loading", wait: t("openwork.runs.reading") }
      : runsLoad.state === "problem"
        ? { state: "error", problem: runsLoad.reason, retry: reloadRuns }
        : runs.length || elsewhere.length || note || lastNight || swarm.line || swarm.questions
          ? { state: "ready" }
          : { state: "empty", empty: runsLoad.data.built ? t("openwork.runs.none") : t("openwork.runs.notBuilt") }),
    body:
      runs.length || elsewhere.length || note || lastNight || swarm.line || swarm.questions ? (
        <div className="ow-stack">
          {swarm.questions ? swarm.questions.body : swarm.line}
          {lastNight ? <LastNight report={lastNight} runs={runs} day={byDay(settings)} /> : null}
          {note}
          {runs.length || elsewhere.length ? <RunsBody runs={runs} elsewhere={elsewhere} plan={plan} puts={viewOf(puts)} onStop={onStop} led={led?.kind === "run" ? led.id : undefined} /> : <p className="ow-none">{t("openwork.runs.none")}</p>}
        </div>
      ) : undefined,
  };

  const plansPanel: PanelDef = {
    id: "plans",
    title: t("openwork.plans.title"),
    // off the overview, where the versions stand: How she works leads to it
    spare: true,
    ...(plansLoad.state === "reading"
      ? { state: "loading", wait: t("openwork.plans.reading") }
      : plansLoad.state === "problem"
        ? { state: "error", problem: plansLoad.reason, retry: reloadPlans }
        : plansLoad.data.plans.length
          ? { state: "ready" }
          : { state: "empty", empty: t("openwork.plans.none") }),
    body: plansLoad.state === "ready" && plansLoad.data.plans.length ? <PlansBody plans={plansLoad.data.plans} settings={plansLoad.data.settings} /> : undefined,
  };

  const versionsPanel: PanelDef = {
    id: VERSIONS,
    title: t("openwork.versions.title"),
    sub: versionsLoad.state === "ready" && !versionsLoad.data.more ? t("openwork.versions.sub", { n: versionsLoad.data.versions.length }) : undefined,
    span: 3,
    rows: many ? 3 : 1,
    ...(homeless
      ? { state: "ready" }
      : plan && !plan.folder
        ? { state: "empty", empty: t("openwork.roadmap.noFolder") }
        : versionsLoad.state === "reading"
          ? { state: "loading", wait: t("openwork.versions.reading") }
          : versionsLoad.state === "problem"
            ? { state: "error", problem: versionsLoad.reason, retry: reloadVersions }
            : { state: "ready" }),
    body: homeless ? (
      <FolderHere
        view={homeless}
        onDone={(view) => {
          both.put(view);
          reloadRoadmap();
          reloadRuns();
        }}
      />
    ) : versionsLoad.state === "ready" ? <VersionList space={project.id} data={versionsLoad.data} closed={closed} onDone={reloadVersions} /> : undefined,
  };

  const how: PanelDef = {
    id: "how",
    title: t("openwork.how.title"),
    span: 3,
    rows: many ? 4 : 1,
    ...fromPlan(),
    body: plan ? <HowSummary plan={plan} puts={closed ? null : viewOf(puts)} plans={plansLoad.state === "ready" && plansLoad.data.plans.length > 0} settings={settings} /> : undefined,
    more: plan ? () => <HowControls space={project.id} plan={plan} handle={handle} puts={puts} closed={closed} settings={settings} /> : undefined,
  };

  return (
    <>
      {closed ? null : <NightOffers />}
      <PanelGrid
        panels={many ? [runsPanel, roadmap, tonightPanel, how, versionsPanel, plansPanel, swarm.panel] : [roadmap, tonightPanel, versionsPanel, runsPanel, how, plansPanel, swarm.panel]}
        label={t("openwork.panels")}
        rows={many ? 12 : 2}
      />
    </>
  );
}
