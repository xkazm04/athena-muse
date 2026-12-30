// The twin a plan calls for, on what is signed (ADR 0210): why, where it would write, and the one control that
// leaves it out. The same line stands on the paper and in the trusted frame.

import type { BuildUp, PlanTwin } from "../../lib/contract";
import { andList } from "../locale/format";
import { t } from "../locale/t";
import { channelName } from "../twins/format";
import { leaveTwinOut, useTwinOut } from "./twinOut";

export function PaperTwin({ b, twin }: { b: BuildUp; twin: PlanTwin }) {
  const out = useTwinOut((s) => s.of.has(b.id));
  return (
    <div className="lm-iv-twin" data-out={out ? "" : undefined}>
      <p dir="auto">{out ? t("interview.paper.twin.none") : twin.why}</p>
      {out ? null : (
        <small>
          {twin.channels.length ? `${t("interview.paper.twin.where", { where: andList(twin.channels.map(channelName)) })} ` : null}
          {t("interview.paper.twin.first")}
        </small>
      )}
      <button type="button" className="lm-link" onClick={() => leaveTwinOut(b.id, !out)}>
        {t(out ? "interview.paper.twin.back" : "interview.paper.twin.out")}
      </button>
    </div>
  );
}
