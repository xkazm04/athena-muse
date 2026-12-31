// What the page keeps for the projects and what it knows of the person as they are shown today, on one panel each, until the
// ways to show them are in (keeps/).

import { useMain } from "../../../../main/store";
import { useShownRoute } from "../../../motion/passage";
import { t } from "../../../locale/t";
import { usePlaces, Waiting } from "../kit";
import { ProjectKept, Projects } from "../Projects";
import { You } from "../You";

export function ProjectsNow() {
  const route = useShownRoute();
  const id = route.view === "athena" ? route.id : undefined;
  const project = usePlaces().find((p) => p.id === id);
  const load = useMain((s) => s.spacesLoad);
  const problem = useMain((s) => s.spacesProblem);
  return (
    <div className="lm-ath-board lm-ath-one">
      {!id ? (
        <Projects />
      ) : project ? (
        <ProjectKept project={project} />
      ) : load === "ready" ? (
        <p className="lm-ath-quiet">{t("athena.project.missing")}</p>
      ) : (
        <Waiting part={{ data: null, problem: load === "problem" ? problem : "" }} again={() => void useMain.getState().loadSpaces()} />
      )}
    </div>
  );
}

export function YouNow() {
  return (
    <div className="lm-ath-board lm-ath-one">
      <You />
    </div>
  );
}
