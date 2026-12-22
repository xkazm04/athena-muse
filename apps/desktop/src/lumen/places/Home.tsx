// Home (ADR 0099): where the window lands with no project open. What waits on the person's signature, their
// projects with what waits in each, her book, what she knows everywhere, the chores, and the pages the older
// frame still holds. "Start a project" opens the build-up (`#start`). It reads only what the window already
// keeps (the projects, the cards, the ledger, core's counts) and the chore library.

import { useEffect, useMemo } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { usePrompts, useStageHead } from "../shell/api";
import { usePending } from "../shell/Dock";
import { PanelGrid } from "../shell/Panel";
import { openSheet, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt } from "../shell/types";
import { usd } from "./load";
import { Fit, Go, Hue, lifeOf, openProject, waitingOf } from "./parts";

/** How many projects the home lists before "All projects". */
export const HOME_PROJECTS = 6;

export function HomePlace() {
  const spaces = useMain((s) => s.spaces);
  const spacesLoad = useMain((s) => s.spacesLoad);
  const spacesProblem = useMain((s) => s.spacesProblem);
  const loadSpaces = useMain((s) => s.loadSpaces);
  const active = useMain((s) => s.active);
  const coreCounts = useMain((s) => s.coreCounts);
  const ledger = useMain((s) => s.ledger);
  const chores = useMain((s) => s.chores);
  const choresLoad = useMain((s) => s.choresLoad);
  const choresProblem = useMain((s) => s.choresProblem);
  const loadChores = useMain((s) => s.loadChores);
  const { cards, held, count } = usePending(null);

  useEffect(() => {
    if (useMain.getState().choresLoad === "idle") void loadChores();
  }, [loadChores]);

  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("brand.name"), t("places.home")],
      title: count ? t("places.home.title.waiting", { n: count }) : t("places.home.title.calm"),
    }),
    [count],
  );
  useStageHead(head);

  const prompts = useMemo<Prompt[]>(
    () => [
      { label: t("places.home.prompt.waiting"), run: () => openSheet(), when: () => count > 0 },
      { label: t("places.home.prompt.start"), run: () => useMain.getState().navigate({ view: "buildup", id: null }) },
      { label: t("places.home.prompt.know") },
    ],
    [count],
  );
  usePrompts(prompts);

  const recent = useMemo(() => [...spaces].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, HOME_PROJECTS), [spaces]);
  const activeName = spaces.find((s) => s.id === active)?.name ?? "";
  const byId = (id: string) => spaces.find((s) => s.id === id)?.name ?? t("places.core");

  const projects: PanelDef = {
    id: "projects",
    title: t("places.home.projects"),
    sub: spaces.length ? t("places.home.projects.sub", { n: spaces.length }) : undefined,
    span: 8,
    rows: 2,
    focusable: false,
    state: spacesLoad === "problem" && !spaces.length ? "error" : spacesLoad === "ready" || spaces.length ? (spaces.length ? "ready" : "empty") : "loading",
    wait: t("places.projects.reading"),
    problem: spacesProblem || t("places.projects.problem"),
    retry: () => void loadSpaces(),
    empty: t("places.projects.none"),
    body: spaces.length ? (
      <div className="lm-pl-stack">
        <Fit className="lm-rows">
          {recent.map((s) => (
            <ProjectRow key={s.id} project={s} active={s.id === active} />
          ))}
        </Fit>
        <div className="lm-pl-actions">
          <Go to={{ view: "buildup", id: null }} label={t("places.start")} primary />
          <Go to={{ view: "projects" }} label={t("places.projects.all.n", { n: spaces.length })} />
        </div>
      </div>
    ) : (
      <div className="lm-pl-actions">
        <Go to={{ view: "buildup", id: null }} label={t("places.start")} primary />
      </div>
    ),
  };

  const waiting: PanelDef = {
    id: "waiting",
    title: t("places.home.waiting"),
    span: 4,
    focusable: false,
    state: count ? "ready" : "empty",
    empty: t("places.home.waiting.none"),
    body: count ? (
      <div className="lm-pl-stack">
        <div className="lm-pl-figrow">
          <span className="lm-figure">{count}</span>
          <button type="button" className="lm-btn" data-primary="" onClick={() => openSheet()}>
            {t("places.home.waiting.open")}
          </button>
        </div>
        <Fit as="ul" className="lm-pl-list">
          {held.slice(0, 3).map((h) => (
            <li key={h.id} dir="auto">{h.title}</li>
          ))}
          {cards.slice(0, Math.max(0, 3 - held.length)).map((c) => (
            <li key={c.id}>
              <bdi>{c.label}</bdi>
              <small dir="auto">{byId(c.space_id)}</small>
            </li>
          ))}
        </Fit>
      </div>
    ) : null,
  };

  const book: PanelDef = {
    id: "book",
    title: t("places.book"),
    span: 4,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-figrow">
          <span className="lm-pl-meta">{ledger ? t("places.home.book.cost", { n: ledger.totals.calls, cost: usd(ledger.totals.cost_usd) }) : ""}</span>
          <Go to={{ view: "athena" }} label={t("places.home.book.open")} />
        </div>
        <p className="lm-pl-line lm-pl-clamp">{activeName ? t("places.home.book.line", { name: activeName }) : t("places.home.book.none")}</p>
      </div>
    ),
  };

  const memory: PanelDef = {
    id: "memory",
    title: t("places.memory.core"),
    span: 4,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-figrow">
          <span className="lm-figure">{coreCounts ? coreCounts.facts : ""}</span>
          <Go to={{ view: "core" }} label={t("places.home.memory.open")} />
        </div>
        <p className="lm-pl-line lm-pl-clamp">
          {coreCounts ? t("places.home.memory.line", { facts: coreCounts.facts, episodes: coreCounts.episodes }) : t("places.home.memory.unknown")}
        </p>
      </div>
    ),
  };

  const library: PanelDef = {
    id: "chores",
    title: t("places.chores"),
    span: 4,
    focusable: false,
    state: choresLoad === "problem" && !chores.length ? "error" : choresLoad === "ready" ? "ready" : "loading",
    wait: t("places.chores.reading"),
    problem: choresProblem || t("places.chores.problem"),
    retry: () => void loadChores(),
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-figrow">
          <span className="lm-figure">{chores.length}</span>
          <Go to={{ view: "chores" }} label={t("places.home.chores.open")} />
        </div>
        <p className="lm-pl-line lm-pl-clamp">{t("places.home.chores.line", { n: chores.length })}</p>
      </div>
    ),
  };

  const elsewhere: PanelDef = {
    id: "elsewhere",
    title: t("places.home.elsewhere"),
    span: 4,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-actions">
          <Go to={{ view: "twins" }} label={t("pages.twins")} />
          <Go to={{ view: "settings", item: "devices" }} label={t("pages.devices")} />
          <Go to={{ view: "settings", item: null }} label={t("pages.settings")} />
        </div>
        <p className="lm-pl-line lm-pl-clamp">{t("places.home.elsewhere.line")}</p>
      </div>
    ),
  };

  return <PanelGrid panels={[projects, waiting, book, memory, library, elsewhere]} label={t("places.home.panels")} />;
}

function ProjectRow({ project, active }: { project: SpaceSummary; active: boolean }) {
  const waiting = waitingOf(project);
  return (
    <button type="button" className="lm-row lm-pl-project" data-ref={project.name} onClick={() => openProject(project)}>
      <span className="lm-pl-project__name">
        <Hue hue={project.hue} />
        <span>
          <b dir="auto">{project.name}</b>
          <small>
            {lifeOf(project)}
            {active ? ` · ${t("places.active")}` : ""}
          </small>
        </span>
      </span>
      {waiting ? <span className="lm-pl-waiting">{waiting}</span> : <span className="lm-pl-meta">{t("places.projects.facts", { n: project.counts.facts })}</span>}
    </button>
  );
}
