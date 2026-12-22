// The chores (ADR 0005, ADR 0099): the library, narrowed by area, each chore with where it stands (proven
// on Meta, rehearsed on fixtures, failing, not proven) and its latest bench verdict; one layer down, a chore
// read whole from the daemon: its promise, the bench's figures with what they were measured on, the apps
// and persona it needs, its brief, its proofs and the command that rehearses it. Beside it, what Athena
// does on her own in every project (the routines), and the way to a chore of the person's own: the build-up.

import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { ChoreDetail, Routine, SpaceSummary } from "../../lib/contract";
import { ROUTINES_IDLE, useMain } from "../../main/store";
import { Prose } from "../../ui/Prose";
import { comma } from "../locale/format";
import { isolated, t } from "../locale/t";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { drill, useLayers, type HeadSpec } from "../shell/state";
import type { PanelDef, StageProps } from "../shell/types";
import { AREAS, ENGINE, SENSE, STATUS, VERDICT, areaWord, arrange, benchCommand, dollars, jobWord, passTone, tally } from "./choreWords";
import { stamp, useRead } from "./load";
import { Fit, Go } from "./parts";
import { RoutineRow, useNow } from "./project/Routines";

export function ChoresPlace({ step }: StageProps) {
  const chores = useMain((s) => s.chores);
  const load = useMain((s) => s.choresLoad);
  const problem = useMain((s) => s.choresProblem);
  const loadChores = useMain((s) => s.loadChores);
  const navigate = useMain((s) => s.navigate);
  const [area, setArea] = useState<string | null>(null);

  useEffect(() => {
    void loadChores();
  }, [loadChores]);

  const head = useMemo<HeadSpec>(
    () => ({ kicker: [t("brand.name"), t("places.chores")], title: chores.length ? t("places.chores.title", { n: chores.length }) : t("places.chores") }),
    [chores.length],
  );
  useStageHead(head);
  usePrompts(null);

  // `#chores/<id>` opens that chore over the library; closing it returns the address to the library.
  const opened = useRef<string | null>(null);
  const title = chores.find((c) => c.id === step)?.short_title ?? step ?? "";
  useEffect(() => {
    if (!step || load !== "ready" || opened.current === step) return;
    opened.current = step;
    drill(title, <Chore id={step} />, "library");
  }, [step, load, title]);
  const record = useLayers((s) => s.record);
  useEffect(() => {
    if (!record && opened.current) {
      opened.current = null;
      if (useMain.getState().route.view === "chore") navigate({ view: "chores" });
    }
  }, [record, navigate]);

  const everywhere = useEverywhere();
  const arranged = useMemo(() => arrange(chores), [chores]);
  const shown = area ? arranged.filter((c) => c.category === area) : arranged;
  const counts = tally(chores);

  const library: PanelDef = {
    id: "library",
    title: t("places.chores.library"),
    sub: area ? t("places.chores.in", { n: shown.length, area: areaWord(area) }) : t("places.chores.all", { n: chores.length }),
    span: 8,
    rows: 2,
    state: load === "problem" && !chores.length ? "error" : load === "ready" || chores.length ? (chores.length ? "ready" : "empty") : "loading",
    wait: t("places.chores.reading"),
    problem: problem || t("places.chores.problem"),
    retry: () => void loadChores(),
    empty: t("places.chores.none"),
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-chips" role="group" aria-label={t("places.chores.areas")}>
          <button type="button" className="lm-chip" aria-pressed={area === null} onClick={() => setArea(null)}>
            {t("places.chores.areas.all", { n: chores.length })}
          </button>
          {AREAS.map((a) => {
            const n = chores.filter((c) => c.category === a).length;
            return (
              <button key={a} type="button" className="lm-chip" aria-pressed={area === a} disabled={!n} onClick={() => setArea(area === a ? null : a)}>
                {areaWord(a)} · {n}
              </button>
            );
          })}
        </div>
        <Fit className="lm-rows">
          {shown.map((c) => {
            const st = STATUS[c.featured];
            return (
              <button key={c.id} type="button" className="lm-row" data-ref={c.short_title} title={c.title} onClick={() => navigate({ view: "chore", id: c.id })}>
                <span>
                  <b>{c.short_title}</b>
                  <small>
                    {areaWord(c.category)} · {jobWord(c.job)}
                    {c.origin === "yours" ? ` · ${t("places.chore.yours")}` : ""}
                  </small>
                </span>
                <span className="lm-pl-state" data-tone={st.tone}>
                  {t(st.word)}
                </span>
              </button>
            );
          })}
        </Fit>
      </div>
    ),
  };

  const standing: PanelDef = {
    id: "standing",
    title: t("places.chores.standing"),
    span: 4,
    focusable: false,
    state: load === "ready" ? "ready" : load === "problem" ? "error" : "loading",
    wait: t("places.chores.reading"),
    problem: problem || t("places.chores.problem"),
    retry: () => void loadChores(),
    body: (
      <ul className="lm-pl-tally">
        {(["proven", "rehearsed", "failing", "unproven"] as const).map((s) => (
          <li key={s} data-tone={STATUS[s].tone}>
            <span className="lm-pl-fig">{counts[s]}</span>
            {t(STATUS[s].word)}
          </li>
        ))}
      </ul>
    ),
  };

  const yours: PanelDef = {
    id: "yours",
    title: t("places.chores.yours"),
    span: 4,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <div className="lm-pl-actions">
          <Go to={{ view: "buildup", id: null }} label={t("places.start")} primary />
        </div>
        <p className="lm-pl-line lm-pl-clamp">{t("places.chores.yours.line")}</p>
      </div>
    ),
  };

  return <PanelGrid panels={[library, standing, yours, everywhere]} label={t("places.chores.panels")} />;
}

/** What Athena does on her own in every project: each project's routines, read when the place opens. */
function useEverywhere(): PanelDef {
  const spaces = useMain((s) => s.spaces);
  const routines = useMain((s) => s.routines);
  const loadRoutines = useMain((s) => s.loadRoutines);
  const now = useNow();
  const ids = spaces.map((s) => s.id).join(",");
  useEffect(() => {
    for (const s of useMain.getState().spaces) void loadRoutines(s.id);
  }, [ids, loadRoutines]);

  const rows: { routine: Routine; project: SpaceSummary }[] = spaces.flatMap((s) => (routines[s.id] ?? ROUTINES_IDLE).list.map((r) => ({ routine: r, project: s })));
  const states = spaces.map((s) => (routines[s.id] ?? ROUTINES_IDLE).load);
  const reading = states.some((l) => l === "idle" || l === "reading") && !rows.length;
  const failed = spaces.filter((s) => (routines[s.id] ?? ROUTINES_IDLE).load === "problem");
  return {
    id: "everywhere",
    title: t("places.rt.everywhere"),
    sub: rows.length ? t("places.rt.sum", { on: rows.filter((r) => r.routine.state === "on").length, n: rows.length }) : undefined,
    span: 12,
    rows: 2,
    state: !spaces.length ? "empty" : reading ? "loading" : failed.length && !rows.length ? "error" : failed.length ? "partial" : rows.length ? "ready" : "empty",
    wait: t("places.rt.reading"),
    problem: t("places.rt.problem"),
    partial: failed.length ? t("places.rt.partial", { names: failed.map((s) => s.name).join(comma()) }) : undefined,
    retry: () => {
      for (const s of failed) void loadRoutines(s.id);
    },
    empty: t("places.rt.none.anywhere"),
    body: (
      <div className="lm-pl-stack">
        <Fit as="ul" className="lm-pl-routines">
          {rows.map(({ routine, project }) => (
            <RoutineRow key={routine.id} routine={routine} now={now} where={project.name} />
          ))}
        </Fit>
      </div>
    ),
  };
}

/** One chore, read whole from the daemon. */
function Chore({ id }: { id: string }) {
  const [read, retry] = useRead<ChoreDetail>(() => api.chore(id), id, t("places.chore.problem"));
  if (read.state === "reading")
    return (
      <p className="lm-wait" role="status">
        {t("panel.reading")}
      </p>
    );
  if (read.state === "problem")
    return (
      <div className="lm-problem" role="alert">
        <p dir="auto">{read.reason}</p>
        <button type="button" className="lm-btn" onClick={retry}>
          {t("panel.retry")}
        </button>
      </div>
    );
  const { chore, brief, persona, apps, proofs, backends } = read.data;
  const st = STATUS[chore.featured];
  const bench = chore.bench;
  return (
    <div className="lm-pl-stack lm-pl-chore">
      <p className="lm-lead">{chore.promise}</p>
      <dl className="lm-fields">
        <div>
          <dt>{t("places.chore.f.area")}</dt>
          <dd>
            {areaWord(chore.category)} · {jobWord(chore.job)}
          </dd>
        </div>
        <div>
          <dt>{t("places.chore.f.standing")}</dt>
          <dd>
            <span className="lm-pl-state" data-tone={st.tone}>
              {t(st.word)}
            </span>
          </dd>
        </div>
        {chore.senses.length ? (
          <div>
            <dt>{t("places.chore.f.senses")}</dt>
            <dd>{chore.senses.map((s) => t(SENSE[s])).join(comma())}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t("places.chore.f.persona")}</dt>
          <dd>{persona || t("places.chore.none")}</dd>
        </div>
        <div>
          <dt>{t("places.chore.f.apps")}</dt>
          <dd>{apps.length ? apps.map((a) => a.name).join(comma()) : t("places.chore.none")}</dd>
        </div>
      </dl>
      {bench ? (
        <section className="lm-pl-stack" aria-label={t("places.bench")}>
          <b>{t("places.bench")}</b>
          <p>
            <span className="lm-pl-state" data-tone={VERDICT[bench.verdict].tone}>
              {t(VERDICT[bench.verdict].word)}
            </span>{" "}
            <span className="lm-pl-meta">{t("places.bench.measured")}</span>
          </p>
          <dl className="lm-fields">
            <div>
              <dt>{t("places.bench.found")}</dt>
              <dd>{t("places.bench.found.v", { found: bench.found, of: bench.eligible })}</dd>
            </div>
            <div>
              <dt>{t("places.bench.value")}</dt>
              <dd>{t("places.bench.value.v", { found: dollars(bench.value_found_usd), of: dollars(bench.value_total_usd) })}</dd>
            </div>
            <div>
              <dt>{t("places.bench.wrong")}</dt>
              <dd>{t("places.bench.wrong.v", { claims: bench.false_claims, dupes: bench.duplicates, traps: bench.traps_filed })}</dd>
            </div>
            <div>
              <dt>{t("places.bench.ran")}</dt>
              <dd>
                {t("places.bench.ran.v", { turns: bench.turns, minutes: Math.round(bench.minutes * 10) / 10, engine: t(ENGINE[bench.engine]), model: bench.model || "-" })}
                {bench.cost_usd !== undefined ? ` · ${t("places.bench.cost", { cost: dollars(bench.cost_usd) })}` : ""}
              </dd>
            </div>
            <div>
              <dt>{t("places.bench.when")}</dt>
              <dd>{stamp(bench.run_at)}</dd>
            </div>
          </dl>
          {bench.reasons.length ? (
            <ul className="lm-pl-list">
              {bench.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : (
        <p>{t("places.bench.none")}</p>
      )}
      {proofs.length ? (
        <section className="lm-pl-stack" aria-label={t("places.proofs")}>
          <b>{t("places.proofs")}</b>
          <ul className="lm-pl-list">
            {proofs.map((p) => (
              <li key={`${p.sense}:${p.id}`}>
                <span className="lm-pl-state" data-tone={passTone(p.passed, chore.featured)}>
                  {p.passed ? t("places.proofs.passed") : t("places.proofs.failed")}
                </span>{" "}
                {p.question}
                <small>
                  {t(SENSE[p.sense])} · {t("places.proofs.bar", { op: p.op === ">=" ? "≥" : "≤", bar: p.bar, measured: p.measured ?? "-", n: p.n })}
                  {p.note ? ` · ${isolated(p.note)}` : ""}
                </small>
              </li>
            ))}
          </ul>
          {Object.keys(backends).length ? <small className="lm-pl-meta">{t("places.proofs.backends", { list: Object.entries(backends).map(([role, b]) => `${role}: ${b}`).join(comma()) })}</small> : null}
        </section>
      ) : null}
      {brief ? (
        <section className="lm-pl-stack" aria-label={t("places.chore.brief")}>
          <b>{t("places.chore.brief")}</b>
          <Prose text={brief} className="lm-pl-prose" />
        </section>
      ) : null}
      <figure className="lm-pl-config">
        <figcaption>{t("places.chore.rehearse")}</figcaption>
        <pre>
          <code>{benchCommand(chore.id)}</code>
        </pre>
      </figure>
    </div>
  );
}
