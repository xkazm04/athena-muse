// The stage of a project's twin (`#projects/<id>/twin/...`, ADR 0210): a twin speaks for the person on the lines
// they gave it, in the project it belongs to. It finds the project's twin and draws the page the address names; the
// daemon's events read again what is on screen. Where the project has none, one begins here.

import { useEffect, useMemo } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { toHash, type TwinPart, type TwinRoute } from "../../main/route";
import { isClosed, useMain } from "../../main/store";
import { useAppEvents } from "../../ui";
import { t } from "../locale/t";
import { useShownRoute } from "../motion/passage";
import { Missing } from "../places/project/ProjectPlace";
import { useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { unfocus, type HeadSpec } from "../shell/state";
import type { StageProps } from "../shell/types";
import { DraftPage } from "./Draft";
import { EntryPage } from "./Entry";
import { MissionPage } from "./Mission";
import { ToProject, TwinWait, useProposal, useTwinIn, useTwinRows } from "./parts";
import { NewTwin } from "./Setup";
import { loadConnections, loadPage, onTwinsEvent } from "./store";
import { TwinPage } from "./Twin";
import { VoicePage } from "./Voice";
import "./twins.css";

export function TwinStage({ project }: StageProps) {
  const route = useShownRoute();
  const spacesLoad = useMain((s) => s.spacesLoad);
  const spacesProblem = useMain((s) => s.spacesProblem);
  const loadSpaces = useMain((s) => s.loadSpaces);
  useAppEvents(onTwinsEvent);
  useEffect(() => {
    void loadConnections();
  }, []);
  // Every twin page is one stage to the shell, so a page opened from another starts with nothing focused.
  const at = JSON.stringify(route);
  useEffect(() => unfocus(), [at]);
  if (route.view === "twin_moved") return <Moved key={route.id} id={route.id} page={route.page} />;
  if (!("space" in route)) return null;
  if (!project)
    return <Missing reading={spacesLoad !== "ready" && spacesLoad !== "problem"} problem={spacesLoad === "problem" ? spacesProblem : ""} retry={() => void loadSpaces()} id={route.space} />;
  return <InProject key={project.id} project={project} route={route} />;
}

function InProject({ project, route }: { project: SpaceSummary; route: TwinRoute }) {
  const found = useTwinIn(project.id);
  const proposed = useProposal(project.id);
  if (found.at === "reading" || found.at === "problem") return <TwinWait problem={found.at === "problem" ? found : undefined} />;
  if (found.at === "none") return isClosed(project) || proposed ? <NoTwin project={project} closed={isClosed(project)} /> : <NewTwin project={project} />;
  const { twin } = found;
  switch (route.view) {
    case "twin_voice":
      return <VoicePage twin={twin} />;
    case "twin_entry":
      return <EntryPage twin={twin} />;
    case "twin_mission":
      return <MissionPage key={route.mission} twin={twin} mid={route.mission} />;
    case "twin_draft":
      return <DraftPage key={route.draft} twin={twin} draft={route.draft} />;
    default:
      return <TwinPage twin={twin} />;
  }
}

/** None may begin here now: the project is closed, or one is proposed already and waits for the signature on its page. */
function NoTwin({ project, closed }: { project: SpaceSummary; closed: boolean }) {
  const head = useMemo<HeadSpec>(() => ({ kicker: [project.name, t("twins.twin")], title: t("twins.twin") }), [project.name]);
  useStageHead(head);
  return (
    <PanelGrid
      label={t("twins.twin")}
      panels={[
        { id: "none", title: t("twins.twin"), span: 12, focusable: false, state: "empty", empty: t(closed ? "twins.none.closed" : "twins.proposed"), body: <ToProject project={project} /> },
      ]}
    />
  );
}

/** An address from before a twin stood under its project: the same page there takes its place, with no step in the
 *  history. A twin nobody knows leads to the projects. */
function Moved({ id, page }: { id: string; page: TwinPart }) {
  const twins = useTwinRows();
  useEffect(() => {
    if (!twins.value) return;
    const row = twins.value.twins.find((x) => x.id === id);
    const to = row ? { ...page, space: row.space_id } : ({ view: "projects" } as const);
    window.history.replaceState(null, "", toHash(to));
    useMain.getState().syncRoute(toHash(to));
  }, [twins.value, id, page]);
  return <TwinWait problem={twins.load === "error" ? { problem: twins.problem, retry: () => void loadPage() } : undefined} />;
}
