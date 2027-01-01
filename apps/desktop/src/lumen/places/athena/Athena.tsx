// Athena's own page (ADR 0197, ADR 0228): she stands there, as large as at Home, and the line she stands on leads into the four
// parts of what she has to show: her days, what she keeps for the projects, what she knows of the person, and how the two of
// them are with each other. Each part has the page for itself; there she stands beside the question box, as on every page
// beside Home.

import { type ComponentType, type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { type AthenaIn, type AthenaRoute } from "../../../main/route";
import { Material } from "../../her/Material";
import { frameOf } from "../../home/poses";
import { t } from "../../locale/t";
import { useMain } from "../../../main/store";
import { useShownRoute } from "../../motion/passage";
import { readBehind } from "../../motion/turns";
import { loadNeeds, useNeeds } from "../../needs/store";
import { useAskHandler, usePrompts, useStageHead } from "../../shell/api";
import { withRefs } from "../../shell/Dock";
import type { HeadSpec } from "../../shell/state";
import { runTurn } from "../../shell/turn";
import type { Prompt } from "../../shell/types";
import { setHere } from "../../shell/words";
import { goTo, SaidLine, useEscape, useHour, usePlaces, useReturn, useSize, useVisit, Waiting } from "./kit";
import { DaysTable } from "./days/DaysTable";
import { ProjectsTable, YouTable } from "./keeps/Table";
import { Draws } from "./lines/Draws";
import { isYours, NAME, PLACES } from "./names";
import { useAllDays } from "./open";
import { Passes } from "./Passes";
import { followAthena, useDays } from "./store";
import { Thread } from "./us/Thread";

const NONE: Prompt[] = [];
/** What each of the four has its page for. */
const PARTS: Record<AthenaIn, ComponentType> = { days: DaysTable, projects: ProjectsTable, you: YouTable, us: Thread };

export function AthenaPlace() {
  const route = useShownRoute();
  const at: AthenaRoute = route.view === "athena" ? route : { view: "athena" };
  const now = useHour();
  useEffect(followAthena, []);
  useEffect(() => readBehind(useNeeds.getState().load === "ready", loadNeeds), []);
  const days = useAllDays(now);
  const { w, h } = useSize();
  const { bar, dock } = frameOf(h);
  const root = useRef<HTMLDivElement>(null);
  const frame = { "--lm-bk-top": `${bar}px`, "--lm-bk-foot": `${dock}px`, "--lm-bk-edge": `${Math.max(24, w * 0.04)}px` } as CSSProperties;
  // the project that is open here, or the one an exchange that is read was in
  const where = useDays((s) => (at.in === "projects" ? at.id : at.id && at.turn ? s[at.id]?.talk.data?.find((x) => x.id === at.turn)?.space_id : undefined));
  const places = usePlaces();
  const project = where ? places.find((p) => p.id === where) : undefined;
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("brand.name")], title: t(at.in ? NAME[at.in] : "brand.name") }), [at.in]));
  usePrompts(NONE); // the ways to begin a sentence stand on the page itself
  // what is asked goes there
  // Her answer to it is shown here too: this project is the one that is open. The shell tells it from the address, in its
  // own effect after this one's and before the next page's (shell/words.ts).
  useEffect(() => setHere(project?.id ?? null), [project?.id]);
  useLayoutEffect(() => () => setHere(null), [project?.id]);
  useAskHandler(
    (words, refs) => {
      if (!project) return false;
      const q = withRefs(words, refs.map((r) => r.label));
      if (q) void runTurn(q, project.id, { typed: true });
      return true;
    },
    project ? t("athena.ask.project", { name: project.name }) : t("athena.ask"),
  );
  // the way in that was opened last has the keyboard again
  const from = useRef("");
  useReturn(at.in !== undefined, from);
  if (at.in) from.current = `.lm-ath-lead [data-part="${at.in}"]`;
  return (
    <>
      <h1 className="lm-announce">{at.in ? `${t("brand.name")}: ${t(NAME[at.in])}` : t("brand.name")}</h1>
      <div ref={root} className="lm-ath" data-in={at.in ?? "lead"} style={frame}>
        <Passes root={root} now={at.in ?? "lead"} />
        {at.in ? (
          <>
            <Material />
            <Whole key={at.in} place={at.in} id={at.id} />
          </>
        ) : (
          <Draws days={days} now={now} w={w} h={h} />
        )}
      </div>
    </>
  );
}

/** One of the four, whole: its name, the way back and to the others, and all the rest of the page for what is in it. */
function Whole({ place, id }: { place: AthenaIn; id?: string }) {
  const ref = useVisit();
  const Part = PARTS[place];
  const [load, problem] = [useMain((s) => s.spacesLoad), useMain((s) => s.spacesProblem)];
  const project = usePlaces().some((p) => p.id === id);
  const missing = place === "projects" && load === "ready" && !!id && !project;
  const title = t(NAME[place]);
  const back = () => goTo(id ? { in: place } : {});
  // the days have steps of their own on the way back (open.ts)
  useEscape(place === "days" ? null : back);
  // a day that is open is the heading itself
  const Title = place === "days" && id ? "p" : "h2";
  return (
    <section ref={ref} tabIndex={-1} className="lm-ath-whole" data-of={place} aria-label={title}>
      <header>
        <button type="button" className="lm-ath-back" aria-label={id ? title : t("athena.back")} title={id ? title : t("athena.back")} onClick={back}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M12.5 4.5 7 10l5.5 5.5" />
          </svg>
        </button>
        <Title className="lm-ath-title" dir="auto">
          {title}
        </Title>
        <nav aria-label={t("athena.places")}>
          {PLACES.filter((k) => k !== place).map((k) => (
            <button key={k} type="button" className="lm-ath-do" data-hers={isYours(k) ? undefined : ""} onClick={() => goTo({ in: k })}>
              {t(NAME[k])}
            </button>
          ))}
        </nav>
      </header>
      {missing ? (
        <p className="lm-ath-quiet" role="status">
          {t("athena.project.missing")}
        </p>
      ) : null}
      {place === "projects" && load === "problem" ? <Waiting part={{ data: null, problem }} again={() => void useMain.getState().loadSpaces()} /> : null}
      <Part />
      <SaidLine />
    </section>
  );
}
