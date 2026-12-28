// What Athena does on her own in every project: each project's routines with when each runs next and what a
// run may spend, read when the place opens. A row's project opens its page, where the last runs are.

import { useEffect } from "react";
import type { Routine, SpaceSummary } from "../../lib/contract";
import { ROUTINES_IDLE, useMain } from "../../main/store";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import type { PanelDef } from "../shell/types";
import { Fit } from "./parts";
import { RoutineRow, useNow } from "./project/Routines";

export function useEverywhere(): PanelDef {
  const spaces = useMain((s) => s.spaces);
  const routines = useMain((s) => s.routines);
  const loadRoutines = useMain((s) => s.loadRoutines);
  const now = useNow();
  const ids = spaces.map((s) => s.id).join(",");
  useEffect(() => {
    for (const s of useMain.getState().spaces) void loadRoutines(s.id);
  }, [ids, loadRoutines]);

  const rows: { routine: Routine; project: SpaceSummary }[] = spaces.flatMap((s) => (routines[s.id] ?? ROUTINES_IDLE).list.map((r) => ({ routine: r, project: s })));
  const pairs = Math.ceil(rows.length / 2);
  const states = spaces.map((s) => (routines[s.id] ?? ROUTINES_IDLE).load);
  const reading = states.some((l) => l === "idle" || l === "reading") && !rows.length;
  const failed = spaces.filter((s) => (routines[s.id] ?? ROUTINES_IDLE).load === "problem");
  return {
    id: "everywhere",
    title: t("places.rt.everywhere"),
    sub: rows.length ? t("places.rt.sum", { on: rows.filter((r) => r.routine.state === "on").length, n: rows.length }) : undefined,
    span: 12,
    rows: Math.max(pairs, Math.min(pairs + 1, 3)), // tall enough that none of them is only counted
    state: !spaces.length ? "empty" : reading ? "loading" : failed.length && !rows.length ? "error" : failed.length ? "partial" : rows.length ? "ready" : "empty",
    wait: t("places.rt.reading"),
    problem: t("places.rt.problem"),
    partial: failed.length ? t("places.rt.partial", { names: failed.map((s) => s.name).join(comma()) }) : undefined,
    retry: () => {
      for (const s of failed) void loadRoutines(s.id);
    },
    empty: t("places.rt.none.anywhere"),
    body: (
      <div className="lm-pl-stack">
        <Fit as="ul" className="lm-pl-routines lm-pl-everywhere">
          {rows.map(({ routine, project }) => (
            <RoutineRow key={routine.id} routine={routine} now={now} where={project} />
          ))}
        </Fit>
      </div>
    ),
  };
}
