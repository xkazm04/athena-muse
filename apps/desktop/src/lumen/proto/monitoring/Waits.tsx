// Which routines are held when a plan is nearly used up or a budget is spent, and which go on (ADR 0072, NEXT-sp).

import { useState } from "react";
import * as api from "../../../lib/api";
import type { Routine } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { useWrites } from "../../settings/reads";
import { holdable } from "./model";
import { useWatch } from "./store";
import { Back } from "./Whole";

export function Waits() {
  const routines = useWatch((s) => s.routines);
  const holding = useWatch((s) => s.usage)?.holding.length ?? 0;
  const spaces = useMain((s) => s.spaces);
  const writes = useWrites();
  // those that can wait first, as it was when it was opened: a row does not run away under the hand
  const [first] = useState(() => new Set(holdable(routines ?? []).filter((r) => r.can_wait).map((r) => r.id)));
  const list = holdable(routines ?? []).sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)) || a.name.localeCompare(b.name));
  const change = (r: Routine) =>
    void writes.run(r.id, async () => {
      const after = await api.changeRoutine(r.id, { can_wait: !r.can_wait });
      useWatch.setState((s) => ({ routines: s.routines?.map((x) => (x.id === r.id ? after : x)) ?? null }));
    });
  return (
    <article className="lm-pp-monitoring__whole" data-kind="waits">
      <header>
        <Back />
        <div className="lm-pp-monitoring__name">
          <h2>{t("pp.monitoring.waits")}</h2>
        </div>
        <p className="lm-pp-monitoring__state">{list.length ? t("pp.monitoring.waits.lead") : t("pp.monitoring.waits.none")}</p>
      </header>
      <ul className="lm-pp-monitoring__routines">
        {list.map((r) => (
          <li key={r.id} data-waits={r.can_wait ? "" : undefined}>
            <span>
              <b dir="auto">{r.name}</b>
              <small dir="auto">{writes.refused[r.id] ?? spaces.find((s) => s.id === r.space_id)?.name ?? ""}</small>
            </span>
            <button type="button" role="switch" aria-checked={r.can_wait} aria-label={`${r.name}: ${t("pp.monitoring.waits.can")}`} disabled={writes.busy === r.id} onClick={() => change(r)}>
              <i aria-hidden="true" />
              {r.state === "paused" ? t("pp.monitoring.waits.paused") : r.can_wait ? t(holding ? "pp.monitoring.waits.held" : "pp.monitoring.waits.can") : t("pp.monitoring.waits.goes")}
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}
