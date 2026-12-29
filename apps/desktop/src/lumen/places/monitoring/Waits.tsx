// Everything she does on her own, in all projects: when each runs next, and whether it is held while a plan is nearly
// used up or a budget is spent (ADR 0072, NEXT-sp). Its project's page has the rest of it: pausing, running, its runs.

import { useState } from "react";
import * as api from "../../../lib/api";
import type { Routine } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { useWrites } from "../../settings/reads";
import { useNow } from "../project/Routines";
import { nextLine } from "../project/routineWords";
import { holdable } from "./model";
import { useWatch } from "./store";
import { Back } from "./Whole";

export function Waits() {
  const routines = useWatch((s) => s.routines);
  const holding = useWatch((s) => s.usage)?.holding.length ?? 0;
  const spaces = useMain((s) => s.spaces);
  const writes = useWrites();
  const now = useNow();
  // those that can wait first, as it was when it was opened: a row does not run away under the hand
  const [first] = useState(() => new Set(holdable(routines ?? []).filter((r) => r.can_wait).map((r) => r.id)));
  const list = holdable(routines ?? []).sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)) || a.name.localeCompare(b.name));
  const change = (r: Routine) =>
    void writes.run(r.id, async () => {
      const after = await api.changeRoutine(r.id, { can_wait: !r.can_wait });
      useWatch.setState((s) => ({ routines: s.routines?.map((x) => (x.id === r.id ? after : x)) ?? null }));
    });
  return (
    <article className="lm-monitoring__whole" data-kind="waits">
      <header>
        <Back />
        <div className="lm-monitoring__name">
          <h2>{t("monitoring.waits")}</h2>
        </div>
        <p className="lm-monitoring__state">{list.length ? t("monitoring.waits.lead") : t("monitoring.waits.none")}</p>
      </header>
      <ul className="lm-monitoring__routines">
        {list.map((r) => (
          <li key={r.id} data-waits={r.can_wait ? "" : undefined}>
            <span>
              <b dir="auto">{r.name}</b>
              <small dir="auto">{writes.refused[r.id] ?? <Where of={r} name={spaces.find((s) => s.id === r.space_id)?.name} now={now} />}</small>
            </span>
            <button type="button" role="switch" aria-checked={r.can_wait} aria-label={`${r.name}: ${t("monitoring.waits.can")}`} disabled={writes.busy === r.id} onClick={() => change(r)}>
              <i aria-hidden="true" />
              {r.state === "paused" ? t("monitoring.waits.paused") : r.can_wait ? t(holding ? "monitoring.waits.held" : "monitoring.waits.can") : t("monitoring.waits.goes")}
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}

function Where({ of, name, now }: { of: Routine; name?: string; now: Date }) {
  if (!name) return <>{nextLine(of, now)}</>;
  return (
    <>
      <button type="button" className="lm-monitoring__of" title={t("places.rt.open", { name })} onClick={() => useMain.getState().navigate({ view: "project", id: of.space_id })}>
        <bdi>{name}</bdi>
      </button>
      {" · "}
      {nextLine(of, now)}
    </>
  );
}
