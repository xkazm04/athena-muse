// A project kept from a need has two compositions on its Use stage (LIFECYCLE.md, 7): its roadmap, which
// it opens on, and the page it was kept with. The answer it was kept with carries the way between them,
// and the person's choice stays where they put it, per project, across visits.

import { create } from "zustand";
import type { SpaceSummary } from "../../lib/contract";
import { t } from "../locale/t";
import type { PanelDef } from "../shell/types";

const KEY = "athena.openwork.keptPage";

function read(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Counts changes, so a view that reads the choice draws again when it changes. */
const useChanges = create<{ n: number }>()(() => ({ n: 0 }));

/** Shows the page a project was kept with (true) or its roadmap (false). */
export function showKeptPage(id: string, page: boolean): void {
  const ids = read().filter((x) => x !== id);
  if (page) ids.push(id);
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    // storage refused: the choice holds until the window reloads
  }
  useChanges.setState((s) => ({ n: s.n + 1 }));
}

/** Whether the page the project was kept with is on its stage instead of its roadmap. */
export function useOnKeptPage(project: SpaceSummary | null | undefined): boolean {
  useChanges((s) => s.n);
  return !!project && project.life === "open" && project.kept_turn !== undefined && read().includes(project.id);
}

/**
 * The answer a project was kept with, with the way to the other composition at its top: to the whole page
 * from the roadmap, back to the roadmap from the page. A project that is not open-ended has only the page.
 */
export function withTheWay(kept: PanelDef | null, project: SpaceSummary | null, toPage: boolean): PanelDef | null {
  if (!kept || !project || project.life !== "open") return kept;
  const label = toPage ? t("openwork.own.toPage") : t("openwork.own.toRoadmap");
  return {
    ...kept,
    body: (
      <div className="ow-kept">
        <button type="button" className="ow-mini" onClick={() => showKeptPage(project.id, toPage)}>
          {label}
        </button>
        {kept.body}
      </div>
    ),
  };
}
