// The stand-in for a stage a wave 1 track builds (the setup, a build-up, Develop): it says plainly that
// the stage is planned and why, reserves the stage's shape as dashed outlines, and points to where the
// same thing can be done today. Live, built, or planned: this is planned, and labelled so.

import { useMemo } from "react";
import { useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { useStageHead } from "./api";
import { phaseLabel } from "./Head";
import { PanelGrid } from "./Panel";
import type { HeadSpec } from "./state";
import type { PanelDef, StageKey, StageProps } from "./types";

interface Plan {
  title: MessageKey;
  why: MessageKey;
  /** The outlines it reserves, by their words. */
  parts: [MessageKey, number][];
  /** Where it can be done today, in the older pages. */
  today?: [MessageKey, () => void];
}

export function PlannedStage({ stage, project, step }: StageProps & { stage: StageKey }) {
  const navigate = useMain((s) => s.navigate);
  const plan: Plan = useMemo(() => {
    switch (stage) {
      case "setup":
        return {
          title: "planned.setup.title",
          why: "planned.setup.why",
          parts: [
            ["planned.setup.engine", 4],
            ["planned.setup.tone", 4],
            ["planned.setup.twin", 4],
          ],
          today: ["planned.setup.today", () => navigate({ view: "settings", item: null })],
        };
      case "build":
        return {
          title: "planned.build.title",
          why: "planned.build.why",
          parts: [
            ["planned.build.question", 7],
            ["planned.build.blueprint", 5],
          ],
          today: project ? ["planned.classic", () => navigate({ view: "project", id: project.id })] : undefined,
        };
      default:
        return {
          title: "planned.develop.title",
          why: "planned.develop.why",
          parts: [
            ["planned.develop.outcome", 12],
            ["planned.develop.grow", 4],
            ["planned.develop.reuse", 4],
            ["planned.develop.close", 4],
          ],
          today: project ? ["planned.classic", () => navigate({ view: "project", id: project.id })] : undefined,
        };
    }
  }, [stage, project, navigate]);

  const head = useMemo<HeadSpec>(
    () => ({
      kicker: stage === "setup" ? [t("setup.kicker"), ...(step ? [step] : [])] : [project?.name ?? "", phaseLabel(stage as "build" | "develop")],
      title: t(plan.title),
    }),
    [stage, step, project, plan.title],
  );
  useStageHead(head);

  const panels: PanelDef[] = [
    {
      id: "planned",
      title: t("planned.tag"),
      span: 12,
      state: "ready",
      focusable: false,
      body: (
        <div className="lm-planned">
          <span className="lm-planned__tag">{t("planned.tag")}</span>
          <p>{t(plan.why)}</p>
          {plan.today ? (
            <button type="button" className="lm-btn" onClick={plan.today[1]}>
              {t(plan.today[0])}
            </button>
          ) : null}
        </div>
      ),
    },
    ...plan.parts.map(([words, span], i) => ({ id: `planned-${i}`, title: t(words), span, state: "pending" as const, wait: t(words) })),
  ];

  return <PanelGrid panels={panels} label={t("planned.label")} />;
}
