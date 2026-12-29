// Home as panels (ADR 0099, ADR 0119), kept beside the living homes (home/Home.tsx): where the window lands with no
// project open. The conversation outside any project stands first, and what is typed or said here goes into it
// (docs/features/partner.md). Beside it the projects and what waits on the person's signature; below, the needs not
// kept yet, her book, what she knows everywhere and the other pages. A need starts from the button under
// one of her replies (docs/features/needs.md); "Start a project" still opens the build-up (`#start`).

import { useEffect, useMemo } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { byUse, isClosed, useMain } from "../../main/store";
import { billedWords, costWords } from "../locale/cost";
import { titleOf } from "../locale/said";
import { t } from "../locale/t";
import { Distance, distanceKey } from "../home/Distance";
import { talkRead } from "../home/store";
import { NeedList } from "../needs/NeedList";
import { loadNeeds, useNeeds } from "../needs/store";
import { useThreadPanel } from "../partner/Thread";
import { useKeyHandler, usePrompts, useStageHead } from "../shell/api";
import { usePending } from "../shell/Dock";
import { runTurn } from "../shell/turn";
import { PanelGrid } from "../shell/Panel";
import { openSheet, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt } from "../shell/types";
import { UnfinishedRow, useUnfinished } from "./unfinished";
import { useHome } from "../home/store";
import { ClampLine, Fit, Go, Hue, lifeOf, openProject, waitingOf, Refusal, findsOf } from "./parts";

/** How many projects the home lists before "All projects". */
export const HOME_PROJECTS = 6;
/** How many unfinished build-ups the home lists, above the projects; the rest are on every project's page. */
export const HOME_UNFINISHED = 1;

export function HomePanels() {
  useKeyHandler(distanceKey);
  const spaces = useMain((s) => s.spaces);
  const spacesLoad = useMain((s) => s.spacesLoad);
  const spacesProblem = useMain((s) => s.spacesProblem);
  const loadSpaces = useMain((s) => s.loadSpaces);
  const active = useMain((s) => s.active);
  const coreCounts = useMain((s) => s.coreCounts);
  const ledger = useMain((s) => s.ledger);
  const { cards, held, count } = usePending(null);
  // all that waits, the days on the projects' pages with it: more than what is to be signed
  const waits = useHome((h) => h.view?.waits_total) ?? count;
  const unfinished = useUnfinished();

  const needs = useNeeds((s) => s.needs);
  const needsLoad = useNeeds((s) => s.load);
  const needsProblem = useNeeds((s) => s.problem);
  useEffect(() => void loadNeeds(), []);
  const talk = useThreadPanel();
  useEffect(() => talkRead, []); // it stands here whole

  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("brand.name"), t("places.home")],
      title: waits > count ? t("places.home.title.all", { n: waits }) : count ? t("places.home.title.waiting", { n: count }) : t("places.home.title.calm"),
      tools: <Distance />,
    }),
    [count, waits],
  );
  useStageHead(head);

  const prompts = useMemo<Prompt[]>(
    () => [
      { label: t("places.home.prompt.waiting"), run: () => openSheet(), when: () => count > 0 },
      { label: t("places.home.prompt.start"), run: () => useMain.getState().navigate({ view: "buildup", id: null }) },
      { label: t("places.home.prompt.know"), run: () => runTurn(t("places.home.prompt.know")) },
    ],
    [count],
  );
  usePrompts(prompts);

  const open = useMemo(() => spaces.filter((s) => !isClosed(s)).sort(byUse), [spaces]);
  const recent = open.slice(0, HOME_PROJECTS);
  const activeName = spaces.find((s) => s.id === active)?.name ?? "";
  const byId = (id: string) => spaces.find((s) => s.id === id)?.name ?? t("places.core");

  const projects: PanelDef = {
    id: "projects",
    title: t("places.home.projects"),
    sub: open.length ? t("places.home.projects.sub", { n: open.length }) : undefined,
    span: 4,
    rows: 2,
    focusable: false,
    state: spacesLoad === "problem" && !spaces.length ? "error" : spacesLoad === "ready" || spaces.length ? (spaces.length ? "ready" : "empty") : "loading",
    wait: t("places.projects.reading"),
    problem: spacesProblem || t("places.projects.problem"),
    retry: () => void loadSpaces(),
    empty: t("places.projects.none"),
    body: (
      <div className="lm-pl-stack">
        {spaces.length || unfinished.items.length ? (
          <Fit className="lm-rows" over={open.length - recent.length + Math.max(0, unfinished.items.length - HOME_UNFINISHED)}>
            {unfinished.items.slice(0, HOME_UNFINISHED).map((b) => (
              <UnfinishedRow key={b.id} b={b} />
            ))}
            {recent.map((s) => (
              <ProjectRow key={s.id} project={s} active={s.id === active} />
            ))}
          </Fit>
        ) : null}
        <Refusal text={unfinished.problem} />
        <div className="lm-pl-actions">
          <Go to={{ view: "buildup", id: null }} label={t("places.start")} primary />
          <Go to={{ view: "lab" }} label={t("lab.title")} />
          {spaces.length || unfinished.items.length > HOME_UNFINISHED ? (
            <Go to={{ view: "projects" }} label={t("places.projects.all.n", { n: spaces.length })} />
          ) : null}
        </div>
      </div>
    ),
  };

  const quiet: PanelDef = {
    id: "needs",
    title: t("once.list"),
    sub: needs.length ? t("once.list.sub", { n: needs.length }) : undefined,
    span: 4,
    rows: 2,
    state: needs.length ? "ready" : needsLoad === "problem" ? "error" : needsLoad === "ready" ? "empty" : "loading",
    wait: t("once.list.reading"),
    problem: needsProblem || t("once.list.problem"),
    retry: () => void loadNeeds(),
    empty: t("once.list.none"),
    body: <NeedList needs={needs} />,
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
              <bdi>{titleOf(c)}</bdi>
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
        <div className="lm-pl-figrow" data-line="">
          <span className="lm-pl-meta" title={ledger ? costWords(ledger.totals) : undefined}>
            {ledger ? t("places.home.book.cost", { n: ledger.totals.calls, cost: billedWords(ledger.totals) }) : ""}
          </span>
          <Go to={{ view: "athena" }} label={t("places.home.book.open")} />
        </div>
        <ClampLine text={activeName ? t("places.home.book.line", { name: activeName }) : t("places.home.book.none")} />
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
        <ClampLine text={coreCounts ? t("places.home.memory.line", { facts: coreCounts.facts, episodes: coreCounts.episodes }) : t("places.home.memory.unknown")} />
      </div>
    ),
  };

  const elsewhere: PanelDef = {
    id: "elsewhere",
    title: t("places.home.elsewhere"),
    span: 8,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-actions">
          <Go to={{ view: "twins" }} label={t("pages.twins")} />
          <Go to={{ view: "settings", item: "devices" }} label={t("pages.devices")} />
          <Go to={{ view: "settings", item: null }} label={t("pages.settings")} />
        </div>
        <ClampLine text={t("places.home.elsewhere.line")} />
      </div>
    ),
  };

  return <PanelGrid panels={[talk, projects, waiting, quiet, book, memory, elsewhere]} label={t("places.home.panels")} />;
}

/** What a project holds, in a word: its facts, or, with none (a project kept from a need remembers none),
 *  the records it keeps. A design in Think lab holds areas, which this list does not count: it says what it is,
 *  and so does an Athena who is being made. */
function heldWord(project: SpaceSummary): string {
  if (project.lab) return t("lab.title");
  if (project.making) return t("making.held");
  const { facts, records = 0 } = project.counts;
  return !facts && records ? t("places.projects.records", { n: records }) : t("places.projects.facts", { n: facts });
}

function ProjectRow({ project, active }: { project: SpaceSummary; active: boolean }) {
  const news = [waitingOf(project), findsOf(project)].filter(Boolean).join(" · ");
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
      {news ? <span className="lm-pl-waiting">{news}</span> : <span className="lm-pl-meta">{heldWord(project)}</span>}
    </button>
  );
}
