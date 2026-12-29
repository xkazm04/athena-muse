// "It's delivered. What next?" (DESIGN.md "2 Use"): the project moves to delivered (`POST
// /spaces/{id}/phase`, which asks no signature: everything still reads and runs, and it can grow again
// or be closed), the projects are read again so the bar says so, and the stage moves to Develop.

import { useMemo } from "react";
import * as api from "../../lib/api";
import type { SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { usePrompts } from "../shell/api";
import { keptToWait } from "../shell/Head";
import type { Phase, Prompt } from "../shell/types";

/** Marks the project delivered and opens Develop; answers a refusal in plain words, or "" when done. */
export async function deliver(spaceId: string, go: (phase: Phase) => void): Promise<string> {
  try {
    await api.setPhase(spaceId, "delivered");
  } catch (e) {
    return reasonOf(e, t("use.deliver.problem"));
  }
  await useMain.getState().loadSpaces();
  go("develop");
  return "";
}

/** The dock's suggestions on Use: delivery while the project is active and something is in it, then two
 *  questions for her. A project kept from a need waits for the person: nothing to deliver, and no report laid
 *  out to ask about. */
export function useUsePrompts(project: SpaceSummary | null, go: (phase: Phase) => void, onProblem: (reason: string) => void): void {
  const list = useMemo<Prompt[] | null>(() => {
    if (!project) return null;
    // one she only looks after has neither: it is not hers to deliver, and it has no report (ADR 0189)
    if (keptToWait(project) || (project.looked && !project.onboarding)) return [{ label: t("ask.suggest.waiting") }];
    const deliverable = (!project.phase || project.phase === "active") && !project.empty;
    // delivery first: the dock keeps the suggestions that fit its width, in order
    return [
      { label: t("use.deliver.prompt"), when: () => deliverable, run: async () => onProblem(await deliver(project.id, go)) },
      { label: t("ask.suggest.waiting") },
      { label: t("use.prompt.why") },
    ];
  }, [project, go, onProblem]);
  usePrompts(list);
}
