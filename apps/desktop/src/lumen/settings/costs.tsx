// Settings · Costs: the ledger (ADR 0014, 0083), every engine call Athena made, newest first, with its
// tokens, its cost and how long it took, month by month and project by project. Sums say what was billed on
// the person's keys, with plan use and unpriced calls apart (ADR NEXT-ae, locale/cost.ts).

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { EngineId, LedgerPage, LedgerRow, Surface } from "../../lib/contract";
import { useMain } from "../../main/store";
import { apartWords, billedFigure, callCost, costWords } from "../locale/cost";
import { said } from "../locale/said";
import { t, wordsDir, type MessageKey } from "../locale/t";
import { engineName } from "./engine";
import { ProjectPick } from "../places/ProjectPick";
import { Field, Glance, Refused, Section, when } from "./parts";
import { createRead, panelState, reasonOf } from "./reads";
import { useSpend } from "./spend";
import type { ItemDef } from "./types";

/** Months shown on the overview and in the table. */
export const MONTHS = 6;
const ROWS = 40;
const MORE = 200;

export const useLedger = createRead(() => api.ledger(ROWS, undefined, MONTHS));

const SURFACE: Record<Surface, MessageKey> = {
  turn: "settings.costs.surface.turn",
  probe: "settings.costs.surface.probe",
  design: "settings.costs.surface.design",
  rehearsal: "settings.costs.surface.rehearsal",
  twin: "settings.costs.surface.twin",
  report: "settings.costs.surface.report",
  routine: "settings.costs.surface.routine",
  replay: "settings.costs.surface.replay",
  run: "runs.surface",
  stand: "settings.costs.surface.stand",
  page: "settings.costs.surface.page",
  page_mend: "settings.costs.surface.page_mend",
  page_live: "settings.costs.surface.page_live",
  page_read: "settings.costs.surface.page_read",
  page_say: "settings.costs.surface.page_say",
  page_carry: "settings.costs.surface.page_carry",
  page_says: "settings.costs.surface.page_says",
  page_reread: "settings.costs.surface.page_reread",
  trade: "settings.costs.surface.trade",
  fill: "settings.costs.surface.fill",
  fill_read: "settings.costs.surface.fill_read",
  consult: "settings.costs.surface.consult",
  reading_file: "settings.costs.surface.reading_file",
  reading: "settings.costs.surface.reading",
  journal: "settings.costs.surface.journal",
  tidy: "settings.costs.surface.tidy",
};

/** A month with no calls. */
const NONE = { calls: 0, cost_usd: 0, cost_estimated: false };

const thisMonth = () => new Date().toISOString().slice(0, 7);

export function useCostsItem(): ItemDef {
  const r = useLedger();
  useEffect(() => {
    if (r.state === "idle") void useLedger.getState().load();
  }, [r.state]);
  const page = r.value;
  const months = page?.months ?? [];
  const now = months.find((m) => m.month === thisMonth());
  const most = Math.max(0.0001, ...months.map((m) => m.cost_usd));
  return {
    id: "costs",
    title: t("settings.costs.title"),
    sub: t("settings.costs.sub"),
    question: t("settings.costs.question"),
    span: 4,
    state: panelState(r, !!page && page.rows.length === 0 && months.length === 0),
    problem: r.problem,
    retry: () => void useLedger.getState().load(),
    empty: t("settings.costs.empty"),
    tag: page && (page.totals.cost_estimated || now?.cost_estimated) ? t("settings.estTag") : undefined,
    glance: page ? (
      <Glance
        figure={
          <>
            <b>{billedFigure(now ?? NONE)}</b>
            <small>{t("settings.costs.calls", { n: now?.calls ?? 0 })}</small>
          </>
        }
        line={t("settings.costs.thisMonth", { month: thisMonth() })}
        extra={
          <>
          {now && apartWords(now) ? <p className="lm-st-line">{apartWords(now)}</p> : null}
          {months.length > 1 ? (
            <span className="lm-st-bars" aria-hidden="true">
              {[...months].reverse().map((m) => (
                <i key={m.month} data-now={m.month === thisMonth() ? "" : undefined} style={{ blockSize: `${Math.max(4, (m.cost_usd / most) * 100)}%` }} />
              ))}
            </span>
          ) : null}
          </>
        }
      />
    ) : null,
    detail: () => <CostsDetail />,
    about: () => <CostsAbout />,
  };
}

function CostsDetail() {
  const all = useLedger((r) => r.value);
  const spaces = useMain((s) => s.spaces);
  const [space, setSpace] = useState<string>("");
  const [limit, setLimit] = useState(ROWS);
  const [page, setPage] = useState<LedgerPage | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  // The overview's read serves every project's first rows; a project or more rows is read here.
  useEffect(() => {
    if (!space && limit === ROWS) {
      setPage(null);
      return;
    }
    let live = true;
    setBusy(true);
    setProblem("");
    api
      .ledger(limit, space || undefined, MONTHS)
      .then((p) => live && setPage(p))
      .catch((e) => live && setProblem(reasonOf(e)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [space, limit]);
  // which engines are billed on a key is the daemon's to say; no row is priced as billed before it has
  const metered = useSpend((r) => r.value)?.metered;
  const spend = useSpend((r) => r.state);
  useEffect(() => {
    if (spend === "idle") void useSpend.getState().load();
  }, [spend]);
  const shown = page ?? all;
  if (!shown) return null;
  const nameOf = (id: string) => (id === "core" ? t("settings.costs.core") : !id ? t("settings.costs.noProject") : (spaces.find((s) => s.id === id)?.name ?? id));
  const months = shown.months ?? [];
  return (
    <>
      <Section title={t("settings.costs.months")} hint={t("settings.costs.months.hint")}>
        <Field label={t("settings.costs.project")}>
          {(p) => (
            <ProjectPick
              {...p}
              className="lm-st-select"
              spaces={spaces}
              value={space}
              onPick={setSpace}
              first={[
                { id: "", label: t("settings.costs.every") },
                { id: "core", label: t("settings.costs.core") },
              ]}
            />
          )}
        </Field>
        {months.length ? (
          <table className="lm-st-table">
            <thead>
              <tr>
                <th scope="col">{t("settings.costs.month")}</th>
                <th scope="col" data-num="">{t("settings.costs.callsHead")}</th>
                <th scope="col" data-num="">{t("settings.costs.billed")}</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month}>
                  <td>{m.month}</td>
                  <td data-num="">{m.calls}</td>
                  <td data-num="">
                    {billedFigure(m)}
                    {apartWords(m) ? <small>{apartWords(m)}</small> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="lm-st-hint">{t("settings.costs.noMonths")}</p>
        )}
        <Refused reason={problem} />
      </Section>
      <Section title={t("settings.costs.recent")} hint={t("settings.costs.recent.hint", { n: shown.rows.length })}>
        {shown.totals.calls ? (
          <p className="lm-st-hint">
            {t("settings.costs.all", { n: shown.totals.calls, where: space ? (space === "core" ? t("settings.costs.core") : nameOf(space)) : t("settings.costs.every"), cost: costWords(shown.totals) })}
          </p>
        ) : null}
        {shown.rows.length ? (
          <table className="lm-st-table">
            <thead>
              <tr>
                <th scope="col">{t("settings.costs.when")}</th>
                <th scope="col">{t("settings.costs.where")}</th>
                <th scope="col">{t("settings.costs.engine")}</th>
                <th scope="col" data-num="">{t("settings.costs.tokens")}</th>
                <th scope="col" data-num="">{t("settings.costs.cost")}</th>
                <th scope="col" data-num="">{t("settings.costs.took")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((row) => (
                <Row key={row.id} row={row} where={nameOf(row.space_id)} metered={metered} />
              ))}
            </tbody>
          </table>
        ) : (
          <p className="lm-st-hint">{t("settings.costs.noRows")}</p>
        )}
        {shown.rows.length >= limit && limit < MORE ? (
          <div className="lm-st-acts">
            <button type="button" className="lm-btn lm-st-mini" disabled={busy} onClick={() => setLimit(MORE)}>
              {busy ? t("settings.reading") : t("settings.costs.more", { n: MORE })}
            </button>
          </div>
        ) : null}
      </Section>
    </>
  );
}

function Row({ row, where, metered }: { row: LedgerRow; where: string; metered: readonly EngineId[] | undefined }) {
  const tokens = row.input_tokens !== undefined || row.output_tokens !== undefined ? t("settings.costs.inOut", { i: row.input_tokens ?? 0, o: row.output_tokens ?? 0 }) : "—";
  const why = !row.ok && row.error ? said(row.error, row.error_code) : "";
  // a call she ended herself since the person had moved on: it says why, and is no failure
  const failed = !row.ok && row.error_code?.code !== "lab.overtaken";
  return (
    <tr data-failed={failed ? "" : undefined}>
      <td>{when(row.ts)}</td>
      <td>
        <bdi>{where}</bdi>
        <small>{t(SURFACE[row.surface])}</small>
      </td>
      <td>
        {engineName(row.engine)}
        {row.model ? <small className="lm-st-mono">{row.model}</small> : null}
        {why ? <small className={failed ? "lm-st-warnText" : undefined} dir={wordsDir(why)}>{why}</small> : null}
      </td>
      <td data-num="">{tokens}</td>
      <td data-num="">{metered ? callCost(row, metered) : "—"}</td>
      <td data-num="">{t("settings.costs.ms", { n: row.latency_ms })}</td>
    </tr>
  );
}

function CostsAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.costs.about.lead")}</p>
      <p>{t("settings.costs.about.est")}</p>
      <p>{t("settings.costs.about.plan")}</p>
      <p>{t("settings.costs.about.cap")}</p>
    </>
  );
}
