// What she keeps for the projects and what she knows of the person as the page showed them before (ADR 0197), on one panel
// each: there to be compared with the new ways (keeps/), and gone once one of those is chosen.

import { useMain } from "../../../../main/store";
import { useShownRoute } from "../../../motion/passage";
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
      ) : load === "ready" ? null : (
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
