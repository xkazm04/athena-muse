// How she works, on the helping computer: which paired computers may have this one work on the project, and
// with how many agents. The person agrees here, on the computer that does the work.

import { useState } from "react";
import * as api from "../../lib/api";
import type { HelpingBody, UsageSetting } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { numberFormat } from "../locale/format";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { useHelping } from "./swarms";
import "./swarm.css";

export function Helping({ space, closed, settings }: { space: string; closed: boolean; settings?: readonly UsageSetting[] }) {
  const { load, reload, put } = useHelping(space);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  if (load.state === "none") return null;
  const save = (body: HelpingBody) => {
    setBusy(true);
    setRefused("");
    api
      .changeHelping(space, body)
      .then(put, (e: unknown) => setRefused(reasonOf(e, t("swarm.refused"))))
      .finally(() => {
        setBusy(false);
        reload();
      });
  };
  const data = load.state === "ready" ? load.data : null;
  const agreed = data?.helpers.filter((h) => h.agreed).map((h) => h.device) ?? [];
  const range = settings?.find((s) => s.key === "swarm_workers");
  const { min, max } = range ?? {};
  return (
    <fieldset className="ow-field ow-helping">
      <legend>{t("swarm.help")}</legend>
      {load.state === "reading" ? <p className="ow-meta">{t("swarm.help.reading")}</p> : null}
      {load.state === "problem" ? (
        <p className="ow-warn" role="alert">
          {t("swarm.help.problem")} {load.reason === t("swarm.help.problem") ? null : <span dir="auto">{load.reason}</span>}{" "}
          <button type="button" className="lm-link" onClick={reload}>
            {t("panel.retry")}
          </button>
        </p>
      ) : null}
      {data ? <p className="ow-meta">{t(data.helpers.length ? "swarm.help.about" : "swarm.help.none")}</p> : null}
      {data?.reason && data.helpers.length ? (
        <p className="ow-meta" dir="auto">
          {said(data.reason, data.reason_code)}
        </p>
      ) : null}
      {data?.helpers.map((h) => (
        <div key={h.device} className="ow-agent">
          <label>
            <input
              type="checkbox"
              checked={h.agreed}
              disabled={closed || busy || (!!h.reason && !h.agreed)}
              onChange={() => save({ devices: h.agreed ? agreed.filter((d) => d !== h.device) : [...agreed, h.device], workers: data.workers })}
            />
            <span dir="auto">{h.name}</span>
          </label>
          {h.reason ? <small dir="auto">{said(h.reason, h.reason_code)}</small> : null}
        </div>
      ))}
      {data && agreed.length ? (
        <label className="ow-field">
          <span>{t("swarm.help.workers")}</span>
          {min === undefined || max === undefined ? (
            <b>{numberFormat().format(data.workers)}</b> // its range is not read: shown, not changed
          ) : (
            <select className="lm-pl-input" value={data.workers} disabled={closed || busy} onChange={(e) => save({ devices: agreed, workers: Number(e.target.value) })}>
              {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => (
                <option key={n} value={n}>
                  {numberFormat().format(n)}
                </option>
              ))}
            </select>
          )}
        </label>
      ) : null}
      {refused ? (
        <p className="ow-warn" role="alert" dir="auto">
          {refused}
        </p>
      ) : null}
    </fieldset>
  );
}
