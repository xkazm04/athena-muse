// Every project (ADR 0099), the bar's "N more" in full: a panel for each, newest first, with its life,
// what waits in it, what it keeps and its brief; open, one takes the stage with its facts and the doors to
// its phase, its own page and its memory. A panel starts another (the build-up, or a name alone), and one
// opens core memory.

import { useMemo, useState } from "react";
import { NAME_MAX, SPACES_MAX, type SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { AdoptStart } from "../openwork/onboard";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import type { HeadSpec } from "../shell/state";
import type { PanelDef } from "../shell/types";
import { ago, firstLine, stamp } from "./load";
import { UnfinishedRow, UnfinishedWords, useUnfinished, type Unfinished } from "./unfinished";
import { Fields, Fit, Go, Hue, lifeOf, openProject, Refusal, waitingOf } from "./parts";

export function ProjectsPlace() {
  const spaces = useMain((s) => s.spaces);
  const spacesLoad = useMain((s) => s.spacesLoad);
  const spacesProblem = useMain((s) => s.spacesProblem);
  const loadSpaces = useMain((s) => s.loadSpaces);
  const active = useMain((s) => s.active);
  const coreCounts = useMain((s) => s.coreCounts);
  const unfinished = useUnfinished();

  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("brand.name"), t("places.projects")],
      title: spaces.length ? t("places.projects.title", { n: spaces.length }) : t("places.projects.none.title"),
    }),
    [spaces.length],
  );
  useStageHead(head);
  usePrompts(null);

  const sorted = useMemo(() => [...spaces].sort((a, b) => b.updated.localeCompare(a.updated)), [spaces]);

  if (!spaces.length && spacesLoad !== "ready") {
    const panel: PanelDef =
      spacesLoad === "problem"
        ? {
            id: "projects",
            title: t("places.projects"),
            span: 12,
            focusable: false,
            state: "error",
            problem: spacesProblem || t("places.projects.problem"),
            retry: () => void loadSpaces(),
          }
        : { id: "projects", title: t("places.projects"), span: 12, focusable: false, state: "loading", wait: t("places.projects.reading") };
    return <PanelGrid panels={[panel]} label={t("places.projects.panels")} />;
  }

  // Starting comes first and stands two rows tall, so its form never hides under the grid's fold.
  const panels: PanelDef[] = [
    {
      id: "start",
      title: t("places.start"),
      span: 4,
      rows: 2,
      focusable: false,
      state: "ready",
      body: <Start count={spaces.length} />,
    },
    // only while there is one (or the list was refused): nothing is shown when there are none
    ...(unfinished.items.length || unfinished.problem ? [unfinishedPanel(unfinished)] : []),
    { id: "adopt", title: t("openwork.adopt.title"), span: 4, rows: 2, focusable: false, state: "ready", body: <AdoptStart full={spaces.length >= SPACES_MAX} /> },
    ...sorted.map((s) => projectPanel(s, s.id === active)),
    {
      id: "core",
      title: t("places.memory.core"),
      span: 4,
      focusable: false,
      state: "ready",
      body: (
        <div className="lm-pl-stack">
          <p className="lm-pl-line">
            {coreCounts ? t("places.home.memory.line", { facts: coreCounts.facts, episodes: coreCounts.episodes }) : t("places.home.memory.unknown")}
          </p>
          <div className="lm-pl-actions">
            <Go to={{ view: "core" }} label={t("places.home.memory.open")} />
          </div>
        </div>
      ),
    },
  ];
  return <PanelGrid panels={panels} label={t("places.projects.panels")} />;
}

function unfinishedPanel(list: Unfinished): PanelDef {
  const rows = list.items.map((b) => <UnfinishedRow key={b.id} b={b} list={list} />);
  return {
    id: "unfinished",
    title: t("places.unfinished"),
    span: 4,
    rows: 2,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        {rows.length ? <Fit className="lm-rows">{rows}</Fit> : null}
        <UnfinishedWords list={list} />
      </div>
    ),
    more: () => (
      <div className="lm-pl-stack">
        <div className="lm-rows">{rows}</div>
        <UnfinishedWords list={list} />
      </div>
    ),
  };
}

function projectPanel(project: SpaceSummary, active: boolean): PanelDef {
  const waiting = waitingOf(project);
  return {
    id: `project:${project.id}`,
    title: project.name,
    sub: lifeOf(project),
    tag: project.draft ? t("places.projects.draft") : active ? t("places.active") : undefined,
    span: 4,
    state: "ready",
    pointAs: project.name,
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-actions">
          <button type="button" className="lm-btn" data-primary="" onClick={() => openProject(project)}>
            {t("places.projects.open")}
          </button>
          <Go to={{ view: "project", id: project.id }} label={t("places.page.step")} />
          {waiting ? <span className="lm-pl-waiting">{waiting}</span> : null}
        </div>
        <div className="lm-pl-about">
          <p className="lm-pl-brief">
            <Hue hue={project.hue} />
            <span className="lm-pl-one" title={project.brief || undefined} dir={project.brief ? "auto" : undefined}>
              {firstLine(project.brief) || t("places.projects.nobrief")}
            </span>
          </p>
          <p className="lm-pl-meta">
            {t("places.projects.kept", { facts: project.counts.facts, episodes: project.counts.episodes })}
            {" · "}
            {t("places.projects.updated", { when: ago(project.updated) })}
          </p>
        </div>
      </div>
    ),
    more: () => <ProjectColumn project={project} active={active} />,
  };
}

function ProjectColumn({ project, active }: { project: SpaceSummary; active: boolean }) {
  const setActive = useMain((s) => s.setActive);
  return (
    <div className="lm-pl-stack">
      {project.brief ? <p className="lm-lead" dir="auto">{project.brief}</p> : <p>{t("places.projects.nobrief")}</p>}
      <Fields
        rows={[
          ["places.projects.f.life", lifeOf(project)],
          ["places.projects.f.kept", t("places.projects.kept", { facts: project.counts.facts, episodes: project.counts.episodes })],
          ["places.projects.f.waiting", waitingOf(project) || t("places.projects.nothing")],
          ["places.projects.f.created", stamp(project.created)],
          ["places.projects.f.updated", stamp(project.updated)],
          ["places.projects.f.recall", project.core_recall === false ? t("places.recall.off") : t("places.recall.on")],
        ]}
      />
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" data-primary="" onClick={() => openProject(project)}>
          {t("places.projects.open")}
        </button>
        <Go to={{ view: "project", id: project.id }} label={t("places.page.step")} />
        <Go to={{ view: "memory", id: project.id }} label={t("places.memory")} />
        {active ? (
          <span className="lm-pl-meta">{t("places.active.long")}</span>
        ) : (
          <button type="button" className="lm-btn" onClick={() => void setActive(project.id)}>
            {t("places.workHere")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Start a project: the build-up asks what it needs; a name alone makes an empty one at once. */
function Start({ count }: { count: number }) {
  const createSpace = useMain((s) => s.createSpace);
  const navigate = useMain((s) => s.navigate);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const full = count >= SPACES_MAX;

  const make = async () => {
    const words = name.trim();
    if (!words || busy || full) return;
    setBusy(true);
    setRefusal("");
    try {
      const made = await createSpace(words);
      setName("");
      navigate({ view: "project", id: made.id });
    } catch (e) {
      setRefusal(reasonOf(e, t("places.start.problem")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lm-pl-stack">
      <p className="lm-pl-line">{t("places.start.line")}</p>
      <div className="lm-pl-actions">
        <Go to={{ view: "buildup", id: null }} label={t("places.start")} primary />
      </div>
      <form
        className="lm-pl-inline"
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <label className="lm-pl-label" htmlFor="lm-pl-name">
          {t("places.start.name")}
        </label>
        <div>
          <input
            id="lm-pl-name"
            className="lm-pl-input"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            disabled={busy || full}
            placeholder={t("places.start.name.placeholder")}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="lm-btn" disabled={busy || full || !name.trim()}>
            {busy ? t("places.start.making") : t("places.start.make")}
          </button>
        </div>
      </form>
      {full ? <p className="lm-pl-meta">{t("places.start.full", { n: SPACES_MAX })}</p> : null}
      <Refusal text={refusal} />
    </div>
  );
}
