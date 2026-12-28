// What Athena does on her own in a project (business Phase 2): a row per routine with when it runs next,
// its last run in words and the daemon's note as given, what it spent (est.), Pause or Resume and Run now,
// the page it reads when it has none, and its last runs one layer down. A `routine` event changes one row
// in place. Every figure is the daemon's.

import { useEffect, useState } from "react";
import * as api from "../../../lib/api";
import type { Routine, RoutineRun, SpaceSummary } from "../../../lib/contract";
import { reasonOf, ROUTINES_IDLE, useMain } from "../../../main/store";
import { usdOf } from "../../locale/format";
import { wordsOf } from "../../locale/said";
import { t } from "../../locale/t";
import { drill } from "../../shell/state";
import type { PanelDef } from "../../shell/types";
import { since } from "../load";
import { Fit, Refusal } from "../parts";
import { endOf, needsUrl, nextLine, runLine, spentLine, toneOf, URL_ASK } from "./routineWords";

/** "12 minutes ago" and "next in 4 hours" move on by themselves. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tm = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(tm);
  }, []);
  return now;
}

/** The routines panel of a project's page; `id` is the panel's. */
export function useRoutinesPanel(project: SpaceSummary, id = "routines"): PanelDef {
  const state = useMain((s) => s.routines[project.id]) ?? ROUTINES_IDLE;
  const loadRoutines = useMain((s) => s.loadRoutines);
  const now = useNow();
  useEffect(() => {
    void loadRoutines(project.id);
  }, [project.id, loadRoutines]);

  const on = state.list.filter((r) => r.state === "on").length;
  const needs = state.list.filter((r) => toneOf(r) === "warn" || needsUrl(r)).length;
  const reading = state.load === "idle" || (state.load === "reading" && !state.list.length);
  return {
    id,
    title: t("places.rt.title"),
    sub: state.list.length ? t("places.rt.sum", { on, n: state.list.length }) + (needs ? ` · ${t("places.rt.needs", { n: needs })}` : "") : undefined,
    span: 7,
    rows: 2,
    state: reading ? "loading" : state.load === "problem" && !state.list.length ? "error" : state.list.length ? "ready" : "empty",
    wait: t("places.rt.reading"),
    problem: state.problem || t("places.rt.problem"),
    retry: () => void loadRoutines(project.id),
    empty: t("places.rt.none"),
    body: (
      <div className="lm-pl-stack">
        <Fit as="ul" className="lm-pl-routines">
          {state.list.map((r) => (
            <RoutineRow key={r.id} routine={r} now={now} />
          ))}
        </Fit>
      </div>
    ),
    more: () => (
      <div className="lm-pl-stack">
        <p className="lm-lead">{t("places.rt.lead")}</p>
        <div className="lm-rows">
          {state.list.map((r) => (
            <button key={r.id} type="button" className="lm-row" onClick={() => drill(r.name, <Runs routine={r} />, id)}>
              <span>
                <b dir="auto">{r.name}</b>
                <small>{r.last_run ? `${since(r.last_run.ended ?? r.last_run.started, now)} · ${runLine(r, r.last_run)}` : t("places.rt.never")}</small>
              </span>
              <span className="lm-pl-meta">{t("places.rt.runs.open")}</span>
            </button>
          ))}
        </div>
      </div>
    ),
  };
}

type Busy = null | "state" | "run" | "url";

/** One routine: what it does next, its last run, and Pause or Resume and Run now. */
export function RoutineRow({ routine, now, where }: { routine: Routine; now: Date; where?: SpaceSummary }) {
  const changeRoutine = useMain((s) => s.changeRoutine);
  const runRoutine = useMain((s) => s.runRoutine);
  const [busy, setBusy] = useState<Busy>(null);
  const [refusal, setRefusal] = useState("");
  const [url, setUrl] = useState("");
  const run = routine.last_run;
  const paused = routine.state === "paused";
  // the page it reads is given on its project's page, which a row of every project's list opens
  const ask = !where && needsUrl(routine) ? URL_ASK[routine.kind] : undefined;
  const spent = spentLine(run);
  const end = run?.outcome === "skipped" ? endOf(run.reason, routine.space_id) : null;
  const urlId = `lm-pl-url-${routine.id}`;

  const doing = async (what: Exclude<Busy, null>, act: () => Promise<unknown>, fallback: string) => {
    setBusy(what);
    setRefusal("");
    try {
      await act();
      return true;
    } catch (e) {
      setRefusal(reasonOf(e, fallback));
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="lm-pl-routine" data-tone={toneOf(routine)} data-state={routine.state} aria-busy={busy === "run"}>
      <div className="lm-pl-routine__what">
        <b dir="auto">{routine.name}</b>
        {where ? (
          <small className="lm-pl-routine__where">
            <button type="button" className="lm-link" title={t("places.rt.open", { name: where.name })} onClick={() => useMain.getState().navigate({ view: "project", id: where.id })}>
              <bdi>{where.name}</bdi>
            </button>
            {" · "}
            {nextLine(routine, now)}
            {" · "}
            {t("places.rt.ceiling", { cost: usdOf(routine.ceiling_usd) })}
          </small>
        ) : (
          <small>{nextLine(routine, now)}</small>
        )}
      </div>
      <div className="lm-pl-routine__last">
        <p>
          {busy === "run"
            ? t("places.rt.running")
            : run
              ? `${since(run.ended ?? run.started, now)} · ${runLine(routine, run)}`
              : t("places.rt.never")}
          {spent && busy !== "run" ? <span className="lm-pl-meta"> · {spent}</span> : null}
        </p>
        {busy !== "run" && run?.note ? <p className="lm-pl-note" dir="auto">{wordsOf(run, "note")}</p> : null}
        {busy !== "run" && end ? (
          <button type="button" className="lm-link" onClick={end.go}>
            {t(end.label)}
          </button>
        ) : null}
      </div>
      <div className="lm-pl-routine__acts">
        <button
          type="button"
          className="lm-btn"
          disabled={busy !== null}
          onClick={() => void doing("state", () => changeRoutine(routine.id, { state: paused ? "on" : "paused" }), t("places.rt.change.problem"))}
        >
          {busy === "state" ? (paused ? t("places.rt.resuming") : t("places.rt.pausing")) : paused ? t("places.rt.resume") : t("places.rt.pause")}
        </button>
        <button
          type="button"
          className="lm-btn"
          data-primary=""
          disabled={busy !== null}
          onClick={() => void doing("run", () => runRoutine(routine.id), t("places.rt.run.problem"))}
        >
          {busy === "run" ? t("places.rt.running.short") : t("places.rt.run")}
        </button>
      </div>
      {ask ? (
        <form
          className="lm-pl-inline lm-pl-routine__url"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = url.trim();
            if (clean) void doing("url", () => changeRoutine(routine.id, { url: clean }), t("places.rt.url.problem")).then((ok) => ok && setUrl(""));
          }}
        >
          <label className="lm-pl-label" htmlFor={urlId}>
            {t(ask.label)}
          </label>
          <div>
            <input
              id={urlId}
              className="lm-pl-input"
              type="url"
              placeholder={t(ask.placeholder)}
              value={url}
              disabled={busy !== null}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button type="submit" className="lm-btn" disabled={busy !== null || !url.trim()}>
              {busy === "url" ? t("places.keeping") : t("places.keep")}
            </button>
          </div>
        </form>
      ) : null}
      <Refusal text={refusal} />
    </li>
  );
}

/** A routine's last runs, newest first, read when opened and again when it runs. */
function Runs({ routine }: { routine: Routine }) {
  const [runs, setRuns] = useState<RoutineRun[] | null>(null);
  const [problem, setProblem] = useState("");
  const [n, setN] = useState(0);
  const now = useNow();
  const last = useMain((s) => s.routines[routine.space_id]?.list.find((r) => r.id === routine.id)?.last_run?.id);
  useEffect(() => {
    let live = true;
    api.routineRuns(routine.id).then(
      (list) => {
        if (!live) return;
        setRuns(list ?? []);
        setProblem("");
      },
      (e: unknown) => live && setProblem(reasonOf(e, t("places.rt.runs.problem"))),
    );
    return () => {
      live = false;
    };
  }, [routine.id, last, n]);

  if (problem)
    return (
      <div className="lm-problem" role="alert">
        <p dir="auto">{problem}</p>
        <button type="button" className="lm-btn" onClick={() => setN((x) => x + 1)}>
          {t("panel.retry")}
        </button>
      </div>
    );
  if (runs === null)
    return (
      <p className="lm-wait" role="status">
        {t("panel.reading")}
      </p>
    );
  if (!runs.length) return <p>{t("places.rt.never")}</p>;
  return (
    <ul className="lm-pl-list">
      {runs.map((x) => (
        <li key={x.id} data-outcome={x.outcome}>
          {runLine(routine, x)}
          <small>
            {since(x.started, now)}
            {spentLine(x) ? ` · ${spentLine(x)}` : ""}
          </small>
          {x.note ? <small dir="auto">{wordsOf(x, "note")}</small> : null}
        </li>
      ))}
    </ul>
  );
}
