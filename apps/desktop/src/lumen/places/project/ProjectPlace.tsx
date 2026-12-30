// A project's own page (ADR 0099), beside its phases on the stepper: everything about the project that is
// not its report. Its name and brief (saved as they are left), whether Athena works here, what she does on
// her own, what she keeps, whether core's facts reach it and whether she may read it when they talk outside
// it (ADR 0119), its twin, the engine it runs on, the sites she opens, the apps and the outside
// agents it lets in, and erasing it, held, with the daemon's own words for what that takes. The report and
// its records are Use's; the delivery and what comes next are Develop's.

import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "../../../lib/api";
import { BRIEF_MAX, NAME_MAX, type Retention, type SightClosed, type SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { lumenRoute } from "../../../main/route";
import { reasonOf, useMain } from "../../../main/store";
import { worded } from "../../locale/said";
import { t, wordsDir, type MessageKey } from "../../locale/t";
import { useBothPanel } from "../../both/Both";
import { useShownRoute } from "../../motion/passage";
import { usePrompts, useStageHead } from "../../shell/api";
import { onWorkView } from "../../shell/Head";
import { PanelGrid } from "../../shell/Panel";
import type { HeadSpec } from "../../shell/state";
import type { PanelDef, StageProps } from "../../shell/types";
import { useRead } from "../load";
import { Go, Hold, lifeOf, Refusal, Switch, waitingOf, WorkHere } from "../parts";
import { useAgentsPanel } from "./Agents";
import { useSchedulesPanel } from "../../standing/Schedules";
import { useAppsPanel } from "./Apps";
import { useEnginePanel } from "./Engine";
import { useRoutinesPanel } from "./Routines";
import { useSitesPanel } from "./Sites";
import { useTwinPanel } from "./Twin";

export function ProjectPlace({ project }: StageProps) {
  const route = useShownRoute();
  const spacesLoad = useMain((s) => s.spacesLoad);
  const spacesProblem = useMain((s) => s.spacesProblem);
  const loadSpaces = useMain((s) => s.loadSpaces);
  const id = route.view === "project" ? route.id : "";
  if (project) return <Page key={project.id} project={project} />;
  return <Missing reading={spacesLoad !== "ready" && spacesLoad !== "problem"} problem={spacesLoad === "problem" ? spacesProblem : ""} retry={() => void loadSpaces()} id={id} />;
}

/** The project is not (or not yet) among the person's projects. */
export function Missing({ reading, problem, retry, id }: { reading: boolean; problem: string; retry: () => void; id: string }) {
  const head = useMemo<HeadSpec>(() => ({ kicker: [t("brand.name"), t("places.page.step")], title: reading ? t("shell.reading") : t("shell.missing") }), [reading]);
  useStageHead(head);
  usePrompts(null);
  const panel: PanelDef = reading
    ? { id: "missing", title: t("places.page.step"), span: 12, focusable: false, state: "loading", wait: t("places.projects.reading") }
    : problem
      ? { id: "missing", title: t("places.page.step"), span: 12, focusable: false, state: "error", problem, retry }
      : {
          id: "missing",
          title: t("places.page.step"),
          span: 12,
          focusable: false,
          state: "empty",
          empty: t("places.page.missing", { id }),
          body: (
            <div className="lm-pl-actions">
              <Go to={{ view: "projects" }} label={t("places.projects.all")} primary />
            </div>
          ),
        };
  return <PanelGrid panels={[panel]} label={t("places.page.panels")} />;
}

function Page({ project }: { project: SpaceSummary }) {
  const head = useMemo<HeadSpec>(() => ({ kicker: [project.name, t("places.page.step")], title: project.name, titleText: project.name }), [project.name]);
  useStageHead(head);
  usePrompts(null);

  const about = useAboutPanel(project);
  const routines = useRoutinesPanel(project);
  const memory = useMemoryPanel(project);
  const sites = useSitesPanel(project);
  const engine = useEnginePanel(project);
  const erase = useErasePanel(project);
  const apps = useAppsPanel(project);
  const agents = useAgentsPanel(project);
  const schedules = useSchedulesPanel(project);
  const both = useBothPanel(project);
  const twin = useTwinPanel(project);
  const standing = project.life === "once" ? [] : [twin ? { ...schedules, span: 12 - twin.span!, rows: twin.rows } : schedules]; // nothing runs for a need answered once
  // memory and engine stand two rows high, with the sites and erasing it beside them
  return <PanelGrid panels={[about, routines, ...(twin ? [twin] : []), ...standing, memory, { ...engine, rows: 2 }, sites, erase, ...(both ? [both] : []), apps, agents]} label={t("places.page.panels")} />;
}

// ---------- its name and brief ----------

/** A field the person edits: the daemon's value until they start, theirs while they type. */
function useDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(value);
  }, [value]);
  return { draft, setDraft, editing };
}

function useAboutPanel(project: SpaceSummary): PanelDef {
  const updateSpace = useMain((s) => s.updateSpace);
  const active = useMain((s) => s.active);
  const name = useDraft(project.name);
  const brief = useDraft(project.brief);
  const [refusal, setRefusal] = useState("");
  const [saved, setSaved] = useState("");

  const save = async (patch: { name?: string; brief?: string }, what: string) => {
    setRefusal("");
    try {
      await updateSpace(project.id, patch);
      setSaved(what);
    } catch (e) {
      setRefusal(reasonOf(e, t("places.about.problem")));
    }
  };
  const saveName = () => {
    name.editing.current = false;
    const clean = name.draft.trim();
    if (!clean) {
      name.setDraft(project.name);
      return;
    }
    if (clean !== project.name) void save({ name: clean }, t("places.about.nameSaved"));
  };
  const saveBrief = () => {
    brief.editing.current = false;
    if (brief.draft !== project.brief) void save({ brief: brief.draft }, t("places.about.briefSaved"));
  };
  const waiting = waitingOf(project);

  return {
    id: "about",
    title: t("places.about"),
    sub: lifeOf(project),
    span: 5,
    rows: 2,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <label className="lm-pl-field">
          <span className="lm-pl-label">{t("places.about.name")}</span>
          <input
            className="lm-pl-input lm-pl-name"
            value={name.draft}
            maxLength={NAME_MAX}
            onFocus={() => (name.editing.current = true)}
            onChange={(e) => name.setDraft(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </label>
        <label className="lm-pl-field">
          <span className="lm-pl-label">{t("places.about.brief")}</span>
          <textarea
            className="lm-pl-input lm-pl-brieftext"
            rows={3}
            maxLength={BRIEF_MAX}
            value={brief.draft}
            onFocus={() => (brief.editing.current = true)}
            onChange={(e) => brief.setDraft(e.target.value)}
            onBlur={saveBrief}
          />
          <small>
            {t("places.about.brief.help")} · {t("places.about.count", { n: brief.draft.length, max: BRIEF_MAX })}
          </small>
        </label>
        <p className="lm-pl-meta" aria-live="polite">
          {saved}
        </p>
        <Refusal text={refusal} />
        <div className="lm-pl-actions">
          {active === project.id ? (
            <span className="lm-pl-state" data-tone="good">
              {t("places.active.long")}
            </span>
          ) : (
            <WorkHere key={project.id} id={project.id} />
          )}
          {waiting ? <span className="lm-pl-waiting">{waiting}</span> : null}
        </div>
      </div>
    ),
  };
}

// ---------- what she keeps here ----------

const SIGHT: Record<SightClosed, MessageKey> = { off: "partner.sight.off", local: "partner.sight.local" };

/** One of the project's switches: thrown, the projects are read again; refused, it says why. */
function useSwitch(set: (on: boolean) => Promise<unknown>, problem: string) {
  const loadSpaces = useMain((s) => s.loadSpaces);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const turn = async (on: boolean) => {
    setBusy(true);
    setRefusal("");
    try {
      await set(on);
      await loadSpaces();
    } catch (e) {
      setRefusal(reasonOf(e, problem));
    }
    setBusy(false);
  };
  return { busy, refusal, turn: (on: boolean) => void turn(on) };
}

function useMemoryPanel(project: SpaceSummary): PanelDef {
  const recall = useSwitch((on) => api.setCoreRecall(project.id, on), t("places.recall.problem"));
  const sight = useSwitch((on) => api.setPartnerSight(project.id, on), t("partner.sight.problem"));
  const on = project.core_recall !== false;
  const closed = project.partner_sight; // why the talk outside any project may not read it; absent while it may
  return {
    id: "memory",
    title: t("places.memory"),
    span: 4,
    rows: 2,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-figrow">
          <p className="lm-pl-line">
            <span className="lm-pl-fig">{project.counts.facts}</span> {t("places.memory.facts.word", { n: project.counts.facts })}
            {" · "}
            <span className="lm-pl-fig">{project.counts.episodes}</span> {t("places.memory.episodes.word", { n: project.counts.episodes })}
          </p>
          <Go to={{ view: "athena", in: "projects", id: project.id }} label={t("places.memory.open")} />
        </div>
        <Switch on={on} busy={recall.busy} label={t("places.recall")} sub={on ? t("places.recall.on") : t("places.recall.off")} onToggle={() => recall.turn(!on)} />
        <Refusal text={recall.refusal} />
        <Switch on={!closed} busy={sight.busy} label={t("partner.sight")} sub={t(closed ? SIGHT[closed] : "partner.sight.on")} onToggle={() => sight.turn(closed !== undefined)} />
        <Refusal text={sight.refusal} />
      </div>
    ),
  };
}

// ---------- erasing it ----------

function useErasePanel(project: SpaceSummary): PanelDef {
  const eraseSpace = useMain((s) => s.eraseSpace);
  const navigate = useMain((s) => s.navigate);
  const [read, retry] = useRead<Retention>(() => api.retention(project.id), project.id, t("places.erase.problem.read"));
  const retention = useMemo(() => (read.state === "ready" ? { ...read, data: worded(read.data) } : read), [read]);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const erase = async () => {
    setBusy(true);
    setRefusal("");
    try {
      await eraseSpace(project.id);
    } catch (e) {
      setRefusal(e instanceof DaemonError && e.error === "space_busy" ? t("places.erase.busy") : reasonOf(e, t("places.erase.problem")));
      setBusy(false);
    }
  };
  const words = retention.state === "ready" ? retention.data.erase : t("places.erase.fallback");
  return {
    id: "erase",
    title: t("places.erase"),
    span: 4,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <Hold label={t("places.erase.hold", { name: project.name })} disabled={busy} onDone={erase} />
        <Refusal text={refusal} />
        {onWorkView(project) && !project.phase ? (
          // its stepper has no Develop step: this is the way to end it and keep what it held
          <button type="button" className="lm-link" onClick={() => navigate(lumenRoute(project.id, "develop"))}>
            {t("places.erase.archive")}
          </button>
        ) : null}
        <p className="lm-pl-line lm-pl-clamp" title={words} dir={wordsDir(words)}>
          {words}
        </p>
      </div>
    ),
    more: () =>
      retention.state === "ready" ? (
        <div className="lm-pl-stack">
          <p className="lm-lead" dir="auto">{retention.data.erase}</p>
          {retention.data.kept.length ? (
            <ul className="lm-pl-list">
              {retention.data.kept.map((k) => (
                <li key={k.what}>
                  <bdi>{k.what}</bdi> · {k.count}
                  <small dir="auto">{k.kept}</small>
                </li>
              ))}
            </ul>
          ) : null}
          {retention.data.elsewhere ? <p dir="auto">{retention.data.elsewhere}</p> : null}
        </div>
      ) : retention.state === "problem" ? (
        <div className="lm-problem" role="alert">
          <p dir="auto">{retention.reason}</p>
          <button type="button" className="lm-btn" onClick={retry}>
            {t("panel.retry")}
          </button>
        </div>
      ) : (
        <p className="lm-wait" role="status">
          {t("panel.reading")}
        </p>
      ),
  };
}
