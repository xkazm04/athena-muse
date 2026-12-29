// A project she looks after, on its own page (ADR 0189): where it stands and the next step, how old that is, and
// what one can ask for from there. Nothing here begins work in the folder: that is asked by its own questions.

import { useState } from "react";
import * as api from "../../lib/api";
import type { SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { Refusal } from "../places/parts";
import type { PanelDef } from "../shell/types";
import { steer, useMany } from "./data";
import { ageOf, standsOf } from "./Where";
import { againOf, GROUPS, noteOf, whenOf } from "./words";

export function lookedPanel(project: SpaceSummary): PanelDef {
  return { id: "looked", title: t("many.panel"), span: 12, state: "ready", focusable: false, body: <Looked project={project} /> };
}

function Looked({ project: s }: { project: SpaceSummary }) {
  const of = s.looked!;
  const refusal = useMany((x) => x.refusal);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const work = async () => {
    setBusy(true);
    setProblem("");
    try {
      const made = await api.adoptFolder({ path: of.folder });
      useMain.getState().navigate({ view: "buildup", id: made.buildup_id });
    } catch (e) {
      setProblem(reasonOf(e, t("openwork.adopt.problem")));
    } finally {
      setBusy(false);
    }
  };
  const open = [of.unsaved ? t("many.more.unsaved", { n: of.unsaved }) : "", of.listed ? t("many.more.listed", { n: of.listed }) : ""].filter(Boolean);
  return (
    <div className="lm-mn-looked">
      <p className="lm-mn-stands" dir="auto">
        {standsOf(s)}
      </p>
      {of.next ? (
        <p className="lm-mn-step">
          <small>{t("many.panel.next")}</small>
          <span dir="auto">{of.next}</span>
        </p>
      ) : null}
      {of.notes && !of.gone ? (
        <ul className="lm-mn-notes">
          {of.notes.map((n) => (
            <li key={`${n.kind} ${n.name}`} dir="auto">
              {noteOf(n)}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="lm-pl-meta">{[ageOf(s), t("many.panel.last", { when: whenOf(of.last) }), againOf(of), ...open].filter(Boolean).join(" · ")}</p>
      <p className="lm-pl-meta">
        <bdi dir="ltr">{of.folder}</bdi>
      </p>
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" disabled={of.state === "waiting" || of.state === "reading"} onClick={() => void steer({ act: "again", space_id: s.id })}>
          {t(of.state === "waiting" || of.state === "reading" ? "many.panel.reading" : "many.panel.again")}
        </button>
        {of.versions ? (
          <button type="button" className="lm-btn" disabled={busy} onClick={() => void work()}>
            {t("many.panel.work")}
          </button>
        ) : null}
        {GROUPS.filter((g) => g !== of.group).map((g) => (
          <button key={g} type="button" className="lm-link" onClick={() => void steer({ act: "group", space_id: s.id, group: g })}>
            {t(`many.act.${g}`)}
          </button>
        ))}
      </div>
      <Refusal text={problem || refusal} />
    </div>
  );
}
