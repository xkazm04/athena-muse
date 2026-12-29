// Every project (ADR 0099), the bar's "N more" in full: a panel for each, those that wait on the person
// first, then the last used, with its life, what waits in it, what it keeps and its brief; open, one takes
// the stage with its facts and the doors to its phase, its own page and its memory. With more than Home
// lists, a box finds one by name or brief. Closed projects are folded into one group. A panel starts
// another (the build-up, or a name alone), and one opens what she knows of the person. Of hundreds, those near the screen are
// drawn and the rest as the page is scrolled to them; what stood after them all then stands before them.

import { useDeferredValue, useMemo, useState } from "react";
import { finder } from "../../lib/find";
import { NAME_MAX, type SpaceSummary } from "../../lib/contract";
import { byUse, isClosed, reasonOf, usedAt, useMain } from "../../main/store";
import { t } from "../locale/t";
import { ManyStart } from "../many/ManyStart";
import { standsOf } from "../many/Where";
import { AdoptStart } from "../openwork/onboard";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { useLayers, type HeadSpec } from "../shell/state";
import type { PanelDef } from "../shell/types";
import { useEverywhere } from "./Everywhere";
import { HOME_PROJECTS } from "./Home";
import { ago, firstLine, stamp } from "./load";
import { UnfinishedRow, useUnfinished, type Unfinished } from "./unfinished";
import { DRAWN_STEP, ErasedLeft, Fields, Fit, Go, Hue, lifeOf, openProject, Refusal, useDrawn, waitingOf, WorkHere } from "./parts";

export function ProjectsPlace() {
  const spaces = useMain((s) => s.spaces);
  const spacesLoad = useMain((s) => s.spacesLoad);
  const spacesProblem = useMain((s) => s.spacesProblem);
  const loadSpaces = useMain((s) => s.loadSpaces);
  const active = useMain((s) => s.active);
  const coreCounts = useMain((s) => s.coreCounts);
  const unfinished = useUnfinished();
  const everywhere = useEverywhere();

  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("brand.name"), t("places.projects")],
      title: spaces.length ? t("places.projects.title", { n: spaces.length }) : t("places.projects.none.title"),
    }),
    [spaces.length],
  );
  useStageHead(head);
  usePrompts(null);

  const [query, setQuery] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const max = useMain((s) => s.settings?.projects_max);
  const sorted = useMemo(() => [...spaces].sort(waitingFirst), [spaces]);

  const open = useMemo(() => sorted.filter((s) => !isClosed(s)), [sorted]);
  const closed = useMemo(() => sorted.filter(isClosed), [sorted]);
  // With no more than Home lists, every project is in sight and there is nothing to find.
  const findable = spaces.length > HOME_PROJECTS;
  const asked = useDeferredValue(query); // the box keeps up with the hands; what matches follows
  const found = useMemo(() => {
    const finds = findable ? finder(asked) : null;
    return finds && sorted.filter(finds);
  }, [findable, asked, sorted]);
  const list = found ?? (showClosed ? [...open, ...closed] : open);
  const [drawn, foot] = useDrawn(list.length, found ? `found:${asked}` : "all");
  const stands = useLayers((s) => s.focused); // the open panel stays, wherever its project moves in the list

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

  const full = max !== undefined && open.length >= max;
  const panel = (s: SpaceSummary) => projectPanel(s, s.id === active);

  const find: PanelDef = {
    id: "find",
    title: t("places.find"),
    span: 4,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <input type="search" className="lm-pl-input" aria-label={t("places.find")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <p className="lm-pl-meta" role="status">
          {found ? (found.length ? t("places.find.found", { n: found.length }) : t("places.find.none")) : ""}
        </p>
      </div>
    ),
  };
  const folded: PanelDef = {
    id: "closed",
    title: t("places.closed"),
    sub: t("places.closed.n", { n: closed.length }),
    span: 4,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" aria-expanded={showClosed} onClick={() => setShowClosed(!showClosed)}>
          {showClosed ? t("places.closed.hide") : t("places.closed.show")}
        </button>
      </div>
    ),
  };

  const core: PanelDef = {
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
          <Go to={{ view: "athena", in: "you" }} label={t("places.home.memory.open")} />
        </div>
      </div>
    ),
  };
  const shown = list.filter((s, i) => i < drawn || stands === `project:${s.id}`).map(panel);
  const many = open.length > DRAWN_STEP;
  const foldedOnes = closed.length ? [folded] : [];

  // Starting comes first and stands two rows tall, so its form never hides under the grid's fold. While
  // something is searched for, what matches stands alone beside the box, closed ones included.
  const panels: PanelDef[] = found
    ? [find, ...shown]
    : [
        ...(findable ? [find] : []),
        {
          id: "start",
          title: t("places.start"),
          span: 4,
          rows: 2,
          focusable: false,
          state: "ready",
          body: <Start full={full} max={max ?? 0} />,
        },
        // only while there is one (or the list was refused): nothing is shown when there are none
        ...(unfinished.items.length || unfinished.problem ? [unfinishedPanel(unfinished)] : []),
        { id: "many", title: t("many.start.title"), span: 4, rows: 2, focusable: false, state: "ready", body: <ManyStart /> },
        { id: "adopt", title: t("openwork.adopt.title"), span: 4, rows: 2, focusable: false, state: "ready", body: <AdoptStart full={full} /> },
        // under hundreds nobody would scroll to what stands last
        ...(many ? [core, everywhere, ...foldedOnes, ...shown] : [...shown.slice(0, open.length), ...foldedOnes, ...shown.slice(open.length), core, everywhere]),
      ];
  return (
    <PanelGrid panels={panels} label={t("places.projects.panels")}>
      {foot}
    </PanelGrid>
  );
}

/** What waits on the person first, then by use. */
const waitingFirst = (a: SpaceSummary, b: SpaceSummary): number =>
  Number(Boolean(b.pending?.total)) - Number(Boolean(a.pending?.total)) || byUse(a, b);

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
        <Refusal text={list.problem} />
      </div>
    ),
    more: () => (
      <div className="lm-pl-stack">
        <div className="lm-rows">{rows}</div>
        <Refusal text={list.problem} />
      </div>
    ),
  };
}

function projectPanel(project: SpaceSummary, active: boolean): PanelDef {
  const waiting = waitingOf(project);
  return {
    id: `project:${project.id}`,
    title: project.name,
    tag: active ? t("places.active") : undefined,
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
            <span className="lm-pl-one" title={(project.looked ? standsOf(project) : project.brief) || undefined} dir={project.brief || project.looked ? "auto" : undefined}>
              {project.looked ? standsOf(project) : firstLine(project.brief) || t("places.projects.nobrief")}
            </span>
          </p>
          <p className="lm-pl-meta">
            {lifeOf(project)}
            {" · "}
            {t("places.projects.kept", { facts: project.counts.facts, episodes: project.counts.episodes })}
            {" · "}
            {t("places.projects.used", { when: ago(usedAt(project)) })}
          </p>
        </div>
      </div>
    ),
    more: () => <ProjectColumn project={project} active={active} />,
  };
}

function ProjectColumn({ project, active }: { project: SpaceSummary; active: boolean }) {
  return (
    <div className="lm-pl-stack">
      {project.brief ? <p className="lm-lead" dir="auto">{project.brief}</p> : <p>{t("places.projects.nobrief")}</p>}
      <Fields
        rows={[
          ["places.projects.f.life", lifeOf(project)],
          ["places.projects.f.kept", t("places.projects.kept", { facts: project.counts.facts, episodes: project.counts.episodes })],
          ["places.projects.f.waiting", waitingOf(project) || t("places.projects.nothing")],
          ["places.projects.f.created", stamp(project.created)],
          ["places.projects.f.used", stamp(usedAt(project))],
          ["places.projects.f.recall", project.core_recall === false ? t("places.recall.off") : t("places.recall.on")],
        ]}
      />
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" data-primary="" onClick={() => openProject(project)}>
          {t("places.projects.open")}
        </button>
        <Go to={{ view: "project", id: project.id }} label={t("places.page.step")} />
        <Go to={{ view: "athena", in: "projects", id: project.id }} label={t("places.memory.open")} />
        {active ? (
          <span className="lm-pl-meta">{t("places.active.long")}</span>
        ) : (
          <WorkHere key={project.id} id={project.id} />
        )}
      </div>
    </div>
  );
}

/** Start a project: the build-up asks what it needs; a name alone makes an empty one at once. */
function Start({ full, max }: { full: boolean; max: number }) {
  const createSpace = useMain((s) => s.createSpace);
  const navigate = useMain((s) => s.navigate);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");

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
      <ErasedLeft />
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
      {full ? <p className="lm-pl-meta">{t("places.start.full", { n: max })}</p> : null}
      <Refusal text={refusal} />
    </div>
  );
}
