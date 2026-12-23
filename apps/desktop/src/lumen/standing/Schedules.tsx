// A project's schedules on its page (LIFECYCLE.md, 5): each reads one page on a site the project trusts
// and keeps what is new; one on a site it does not trust yet waits for that signature and says so. At L0
// the schedules and when each runs next; one layer up, the form that adds one, removing
// (held), and what keeps running with the window closed. Pause, Resume and Run now are the routines
// panel's, where each schedule stands too.

import { useEffect, useState, type FormEvent } from "react";
import * as api from "../../lib/api";
import { NAME_MAX, type Routine, type SpaceSummary } from "../../lib/contract";
import { reasonOf, ROUTINES_IDLE, useMain } from "../../main/store";
import { comma } from "../locale/format";
import { t, wordsDir } from "../locale/t";
import { Fit, Hold, Refusal } from "../places/parts";
import { cutShort, nextLine } from "../places/project/routineWords";
import { useNow } from "../places/project/Routines";
import { hostOf } from "../places/project/Sites";
import { focusPanel, openSheet, useLayers } from "../shell/state";
import type { PanelDef } from "../shell/types";
import { BackstopLine, BackstopOffer } from "./Backstop";
import { blindOf } from "./blind";
import { useStanding } from "./state";
import "./standing.css";

const PANEL = "schedules";
/** The daemon's own floor (`CADENCE_MIN_S`), said under the field. */
const LEAST_MINUTES = 15;
const ASK_MAX = 500;

/** "Every 30 minutes" or "Every day at 09:00". */
export function whenLine(routine: Routine): string {
  return routine.at ? t("standing.daily", { at: routine.at }) : t("standing.every", { n: Math.round(routine.cadence_s / 60) });
}

export function useSchedulesPanel(project: SpaceSummary): PanelDef {
  const routines = useMain((s) => s.routines[project.id]) ?? ROUTINES_IDLE;
  const loadRoutines = useMain((s) => s.loadRoutines);
  // the sites panel beside this one reads them; the form only names them, so it never waits for them
  const sites = useMain((s) => s.sites[project.id]);
  const loadStanding = useStanding((s) => s.load);
  const now = useNow();
  const focused = useLayers((s) => s.focused === PANEL);
  const mine = routines.list.filter((r) => r.kind === "fetch");
  const on = mine.filter((r) => r.state === "on" && !r.trust).length;
  const waiting = mine.filter((r) => r.trust === "waiting").length;
  // a schedule added, removed, paused, resumed or signed for changes what keeps running
  const shape = mine.map((r) => `${r.id}:${r.state}:${r.trust ?? ""}`).join(" ");
  useEffect(() => {
    void loadStanding();
  }, [loadStanding, shape]);

  const closed = project.phase === "closed";
  const failed = routines.load === "problem" && !routines.list.length;
  const reading = routines.load === "idle" || (routines.load === "reading" && !routines.list.length);
  return {
    id: PANEL,
    title: t("standing.title"),
    sub: mine.length ? t("standing.sum", { n: on }) + (waiting ? ` · ${t("standing.sum.waiting", { n: waiting })}` : "") : undefined,
    span: 12,
    state: failed ? "error" : reading ? "loading" : mine.length ? "ready" : "empty",
    wait: t("standing.reading"),
    problem: routines.problem || t("standing.problem"),
    retry: () => void loadRoutines(project.id),
    empty: closed ? t("standing.closed") : t("standing.none"),
    body: focused ? (
      // one layer up: each schedule whole, beside the form that adds one
      <div className="lm-pl-stack">
        {mine.map((r) => (
          <ScheduleRow key={r.id} routine={r} />
        ))}
        {mine.length ? <p className="lm-pl-meta">{t("standing.remove.keeps")}</p> : null}
        <BackstopLine />
      </div>
    ) : (
      <div className="lm-pl-stack lm-st-body">
        {mine.length ? (
          <Fit as="ul" className="lm-st-list">
            {mine.map((r) => (
              <li key={r.id} className="lm-st-row">
                <b dir="auto">{r.name}</b>
                <small>
                  {whenLine(r)} · <bdi>{hostOf(originOf(r.url))}</bdi> · {nextLine(r, now)}
                  {cutShort(r.last_run) ? ` · ${t("places.rt.cut")}` : null}
                </small>
                <Blind routine={r} />
                <SignIt routine={r} />
              </li>
            ))}
          </Fit>
        ) : null}
        {!closed ? (
          <div className="lm-pl-actions">
            <button type="button" className="lm-btn" onClick={() => focusPanel(PANEL)}>
              {t("standing.add")}
            </button>
          </div>
        ) : null}
      </div>
    ),
    more: () => (
      <div className="lm-pl-stack">
        <p className="lm-lead">{closed ? t("standing.closed") : t("standing.lead")}</p>
        {mine.length ? <BackstopOffer /> : null}
        {closed ? null : <ScheduleForm spaceId={project.id} origins={(sites ?? []).map((s) => s.origin)} />}
      </div>
    ),
  };
}

/** A schedule's page without its path; the address itself when it does not parse. */
export function originOf(url: string | undefined): string {
  try {
    return new URL(url ?? "").origin;
  } catch {
    return url ?? "";
  }
}

/** That the schedule may have stopped working, while its runs say so. */
export function Blind({ routine }: { routine: Routine }) {
  const words = blindOf(routine);
  return words ? (
    <small className="lm-st-blind" dir="auto">
      {words}
    </small>
  ) : null;
}

/** The signature a schedule waits for, on the sheet; nothing once its site is trusted. */
function SignIt({ routine }: { routine: Routine }) {
  if (!routine.trust_card) return null;
  return (
    <button type="button" className="lm-link lm-st-sign" onClick={() => openSheet(routine.trust_card)}>
      {t("standing.sign")}
    </button>
  );
}

function ScheduleRow({ routine }: { routine: Routine }) {
  const loadRoutines = useMain((s) => s.loadRoutines);
  const loadSites = useMain((s) => s.loadSites);
  const [refusal, setRefusal] = useState("");
  const [busy, setBusy] = useState(false);
  const now = useNow();
  const remove = async () => {
    setBusy(true);
    setRefusal("");
    try {
      await api.removeRoutine(routine.id);
      // with the last schedule on a site goes the trust its signature gave
      await Promise.all([loadRoutines(routine.space_id), loadSites(routine.space_id)]);
    } catch (e) {
      setRefusal(reasonOf(e, t("standing.remove.problem")));
      setBusy(false);
    }
  };
  return (
    <div className="lm-st-detail">
      <b dir="auto">{routine.name}</b>
      <small>
        {whenLine(routine)} · {nextLine(routine, now)}
        {cutShort(routine.last_run) ? ` · ${t("places.rt.cut")}` : null}
      </small>
      <Blind routine={routine} />
      <small dir="ltr" className="lm-st-url">
        {routine.url}
      </small>
      {routine.trust === "missing" ? (
        <p className="lm-pl-line">{t("standing.row.missing.help", { site: hostOf(originOf(routine.url)) })}</p>
      ) : null}
      <SignIt routine={routine} />
      {routine.ask ? (
        <p className="lm-pl-line" dir={wordsDir(routine.ask)}>
          {t("standing.row.keeps", { ask: routine.ask })}
        </p>
      ) : null}
      <span aria-label={t("standing.remove.label", { name: routine.name })} role="group">
        <Hold label={t("standing.remove")} disabled={busy} onDone={remove} />
      </span>
      <Refusal text={refusal} />
    </div>
  );
}

function ScheduleForm({ spaceId, origins }: { spaceId: string; origins: string[] }) {
  const loadRoutines = useMain((s) => s.loadRoutines);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [ask, setAsk] = useState("");
  const [daily, setDaily] = useState(false);
  const [minutes, setMinutes] = useState("60");
  const [at, setAt] = useState("09:00");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const full = name.trim() && url.trim() && ask.trim() && (daily ? at : minutes.trim());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!full) return;
    setBusy(true);
    setRefusal("");
    try {
      await api.addSchedule(spaceId, {
        name: name.trim(),
        url: url.trim(),
        ask: ask.trim(),
        ...(daily ? { at } : { every_minutes: Number(minutes) }),
      });
      setName("");
      setUrl("");
      setAsk("");
      await loadRoutines(spaceId);
    } catch (err) {
      setRefusal(reasonOf(err, t("standing.add.problem")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="lm-pl-stack lm-st-form" onSubmit={(e) => void submit(e)} aria-label={t("standing.add")}>
      <label className="lm-pl-field">
        <span className="lm-pl-label">{t("standing.form.name")}</span>
        <input className="lm-pl-input" value={name} maxLength={NAME_MAX} placeholder={t("standing.form.name.placeholder")} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="lm-pl-field">
        <span className="lm-pl-label">{t("standing.form.url")}</span>
        <input className="lm-pl-input" dir="ltr" type="url" list="lm-st-sites" value={url} placeholder={origins[0]} onChange={(e) => setUrl(e.target.value)} />
        <small>
          {origins.length ? t("standing.form.url.help", { sites: origins.map(hostOf).join(comma()) }) : t("standing.form.url.first")}
        </small>
      </label>
      <datalist id="lm-st-sites">
        {origins.map((o) => (
          <option key={o} value={`${o}/`} />
        ))}
      </datalist>
      <label className="lm-pl-field">
        <span className="lm-pl-label">{t("standing.form.ask")}</span>
        <textarea className="lm-pl-input" rows={2} value={ask} maxLength={ASK_MAX} placeholder={t("standing.form.ask.placeholder")} onChange={(e) => setAsk(e.target.value)} />
      </label>
      <fieldset className="lm-st-when">
        <legend className="lm-pl-label">{t("standing.form.when")}</legend>
        <label>
          <input type="radio" name="lm-st-when" checked={!daily} onChange={() => setDaily(false)} />
          {t("standing.form.every")}
        </label>
        <label>
          <input type="radio" name="lm-st-when" checked={daily} onChange={() => setDaily(true)} />
          {t("standing.form.daily")}
        </label>
      </fieldset>
      {daily ? (
        <label className="lm-pl-field">
          <span className="lm-pl-label">{t("standing.form.time")}</span>
          <input className="lm-pl-input" dir="ltr" type="time" value={at} onChange={(e) => setAt(e.target.value)} />
        </label>
      ) : (
        <label className="lm-pl-field">
          <span className="lm-pl-label">{t("standing.form.minutes")}</span>
          <input className="lm-pl-input" dir="ltr" type="number" inputMode="numeric" min={LEAST_MINUTES} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          <small>{t("standing.form.minutes.help", { least: LEAST_MINUTES })}</small>
        </label>
      )}
      <Refusal text={refusal} />
      <div className="lm-pl-actions">
        <button type="submit" className="lm-btn" data-primary="" disabled={busy || !full}>
          {busy ? t("standing.add.doing") : t("standing.add")}
        </button>
      </div>
    </form>
  );
}
