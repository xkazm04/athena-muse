// What she keeps for the projects (ADR NEXT-sp): each project by its name, with as many marks as it has facts, so that the
// ones she knows most of are seen among dozens; pointed at, the newest thing she keeps for it is said. Words find a project
// by its name and a fact in any of them. One project has all that is kept for it, and whether core's facts reach it.

import { useEffect, useRef, useState } from "react";
import * as api from "../../../lib/api";
import type { MemoryRow, SpaceSummary } from "../../../lib/contract";
import { finder } from "../../../lib/find";
import { byUse, useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { ago } from "./words";
import { Switch } from "../parts";
import { Always, Facts, Find, Kept, More, useRows, useTyped } from "./facts";
import { act, changedHere, goTo, openPlace, usePlaces, useStill, Waiting } from "./kit";
import { byPage, useAthena } from "./store";

/** A project has at most so many marks; past that they say only that there are many. */
const MARKS_MOST = 12;

export function Projects() {
  const spaces = useMain((s) => s.spaces);
  const load = useMain((s) => s.spacesLoad);
  const problem = useMain((s) => s.spacesProblem);
  const [typed, words, setTyped] = useTyped();
  const found = useRows("", "fact", words, { on: words !== "", everywhere: true });
  const [at, setAt] = useState<string | null>(null);
  const [bare, setBare] = useState(false);
  const finds = finder(words);
  const all = [...spaces].sort(byUse);
  const kept = all.filter((s) => s.counts.facts);
  const shown = finds ? all.filter(finds) : bare ? all : kept;
  const facts = (found.data?.rows ?? []).filter((f) => f.space_id);
  const places = usePlaces();
  const nameOf = (f: MemoryRow) => places.find((s) => s.id === f.space_id)?.name ?? "";
  return (
    <>
      <Find value={typed} onChange={setTyped} label={t("athena.projects.find")} />
      {shown.some((s) => s.counts.facts) ? <Newest project={spaces.find((s) => s.id === at) ?? null} /> : null}
      <div className="lm-ath-scroll">
        {load !== "ready" ? <Waiting part={{ data: load === "problem" ? true : null, problem: load === "problem" ? problem : "" }} again={() => void useMain.getState().loadSpaces()} /> : null}
        <ul className="lm-ath-projects" onPointerLeave={() => setAt(null)}>
          {shown.map((s) => (
            <li key={s.id}>
              <button type="button" data-project={s.id} data-bare={s.counts.facts ? undefined : ""} aria-label={t("athena.projects.one", { name: s.name, n: s.counts.facts })} onClick={() => goTo({ in: "projects", id: s.id })} onPointerEnter={() => setAt(s.id)} onFocus={() => setAt(s.id)} onBlur={() => setAt(null)}>
                <bdi>{s.name}</bdi>
                <Marks n={s.counts.facts} />
              </button>
            </li>
          ))}
        </ul>
        {!finds && load === "ready" && !kept.length ? <p className="lm-ath-quiet">{t("athena.projects.none")}</p> : null}
        {!finds && kept.length < all.length ? (
          <div className="lm-ath-deeds">
            <button type="button" className="lm-ath-do" aria-expanded={bare} onClick={() => setBare((b) => !b)}>
              {bare ? t("athena.projects.bare.hide") : t("athena.projects.bare", { n: all.length - kept.length })}
            </button>
          </div>
        ) : null}
        {words ? (
          <section className="lm-ath-part">
            <Waiting part={found} again={found.again} />
            {found.data && !facts.length && !shown.length ? <p className="lm-ath-quiet" role="status">{t("athena.find.none")}</p> : null}
            <Facts facts={facts} label={t("athena.projects")} of={nameOf} />
            <More part={found} />
          </section>
        ) : null}
      </div>
    </>
  );
}

function Marks({ n }: { n: number }) {
  return (
    <span className="lm-ath-seeds" aria-hidden="true" data-many={n > MARKS_MOST || undefined}>
      {Array.from({ length: Math.min(n, MARKS_MOST) }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

/** The newest fact of the project that is pointed at. It has its place while nothing is, so nothing moves. */
function Newest({ project }: { project: SpaceSummary | null }) {
  const [told, setTold] = useState<Record<string, MemoryRow | null>>({});
  const kept = useAthena((s) => s.kept.data);
  const id = project?.id ?? "";
  const known = kept?.find((f) => f.space_id === id) ?? told[id];
  const since = useStill(() => (known ? ago(known.created) : ""));
  const asks = !!project && known === undefined && project.counts.facts > 0;
  useEffect(() => {
    if (!asks) return;
    let live = true;
    // one that is only passed over is not asked for
    const timer = setTimeout(() => {
      api.memory(id, "fact", 1).then(
        ({ rows }) => live && setTold((all) => ({ ...all, [id]: rows[0] ?? null })),
        () => undefined, // it is said once it is opened
      );
    }, 120);
    return () => void ((live = false), clearTimeout(timer));
  }, [asks, id]);
  return (
    <p className="lm-ath-newest" aria-live="polite">
      {known ? (
        <>
          <span dir="auto">{known.line}</span> <small>{since}</small>
        </>
      ) : (
        <span>{t(project && !project.counts.facts ? "athena.projects.empty" : "athena.projects.lead")}</span>
      )}
    </p>
  );
}

/** All that is kept for one project. */
export function ProjectKept({ project }: { project: SpaceSummary }) {
  const last = useRows(project.id, "episode", "", { step: 1 });
  const loadSpaces = useMain((s) => s.loadSpaces);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const on = project.core_recall !== false;
  const said = last.data?.rows[0];
  const when = useStill(() => (said ? ago(said.created) : ""));
  const recall = async () => {
    setBusy(true);
    await act(() => api.setCoreRecall(project.id, !on).then(loadSpaces).then(changedHere), "");
    if (live.current) setBusy(false);
  };
  return (
    <Kept
      space={project.id}
      label={t("athena.projects")}
      none={t("athena.project.none")}
      always
      after={(core) => (
        <section className="lm-ath-part" data-yours="">
          <h3>{t("athena.project.core")}</h3>
          <Always standing={core} />
          <Switch on={on} busy={busy} label={t("athena.project.recall")} sub={t(on ? "athena.project.recall.on" : "athena.project.recall.off")} onToggle={() => void recall()} />
        </section>
      )}
    >
      <div className="lm-ath-deeds">
        <button type="button" className="lm-ath-do" data-hers="" onClick={() => openPlace(project)}>
          {t("athena.project.open")}
        </button>
        {said ? (
          <button type="button" className="lm-ath-do" data-hers="" onClick={() => goTo({ in: "days", id: byPage()(Date.parse(said.created)), turn: said.turn_id })}>
            {t("athena.project.last", { when })}
          </button>
        ) : null}
      </div>
    </Kept>
  );
}
