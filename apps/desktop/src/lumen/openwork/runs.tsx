// The runs of a project: what agents did, by how it stands. Few stand in a row, newest first. Once there are more they stand in
// groups, what needs the person first, the newest few of each and the rest behind a press, and what belongs to a run opens in
// its row: thirty pieces that wait are read at a glance, and a remark of ten thousand letters takes three lines until somebody
// wants it whole.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AgentRun, ElsewhereRun, PutsInView, Roadmap, RunCheck } from "../../lib/contract";
import { comma } from "../locale/format";
import { said } from "../locale/said";
import { isolated, t } from "../locale/t";
import { ago, day } from "../places/load";
import { openSheet } from "../shell/state";
import { inOrder, standsOf, STANDS, type Stands } from "./model";
import { byWord } from "./putsin";

/** So many rows need no groups. */
const FLAT = 4;
/** The newest of a group, before its rest is asked for; of what needs the person a few more. */
const FEW = 3, FEW_YOURS = 5;
/** Words longer than this are cut to some lines where nothing measures them (a test). */
const LONG = 320;

const agentName = (a: AgentRun["agent"]) => t(`openwork.agent.${a}`);

/** Words of any length, cut to a few lines with a press for the rest. What is cut stands in the page whole. */
export function Long({ className, words, dir }: { className: string; words: string; dir?: "auto" }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(words.length > LONG), [all, setAll] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || all || !el.clientHeight) return;
    const look = () => setCut(el.scrollHeight > el.clientHeight + 2);
    look();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(look);
    ro.observe(el);
    return () => ro.disconnect();
  }, [words, all]);
  return (
    <div className="ow-long">
      <p ref={ref} className={className} dir={dir} data-cut={all ? undefined : ""}>{words}</p>
      {cut || all ? (
        <button type="button" className="lm-link ow-long__all" aria-expanded={all} onClick={() => setAll(!all)}>{t(all ? "openwork.long.less" : "openwork.long.all")}</button>
      ) : null}
    </div>
  );
}

/** A setup command or check that did not pass: whether it failed before the agent did anything, and the end
 *  of what it printed, folded (`told`: the run's reason says the first already). Those are the command's own words, shown as plain text and nothing else. */
export function FailedCommand({ check, told }: { check: RunCheck; told: boolean }) {
  return (
    <div className="ow-failed">
      {check.already && !told ? <p className="ow-warn">{t("openwork.runs.already", { command: isolated(check.command) })}</p> : null}
      {check.anew?.length ? <p className="ow-warn">{t("openwork.runs.anew", { names: check.anew.map(isolated).join(comma()) })}</p> : null}
      {check.tail ? (
        // opened at its end, where a program says what went wrong
        <details
          onToggle={(e) => {
            const pre = e.currentTarget.querySelector("pre");
            if (pre) pre.scrollTop = pre.scrollHeight;
          }}
        >
          <summary>{t("openwork.runs.tail", { command: isolated(check.command) })}</summary>
          <p className="ow-meta">{t("openwork.runs.output")}</p>
          <pre dir="ltr" tabIndex={0} aria-label={t("openwork.runs.tail", { command: check.command })}>
            {check.tail}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

/** What failed on the merged result, and whether the branch alone fails it too; the output is the
 *  command's own words, shown as every failed command's. */
function MergedChecks({ checks }: { checks: RunCheck[] }) {
  return (
    <div className="ow-failed">
      <p className="ow-meta">{t("openwork.runs.merged")}</p>
      {checks.map((c, i) => (
        <div key={`${i}:${c.command}`}>
          <p className="ow-warn">{t(c.already ? "openwork.runs.mergedAlready" : "openwork.runs.mergedFailed", { command: isolated(c.command) })}</p>
          {/* said above: the folded output alone */}
          <FailedCommand check={{ ...c, already: undefined }} told />
        </div>
      ))}
    </div>
  );
}

const NONE: readonly ElsewhereRun[] = [];

interface Placed {
  run: AgentRun;
  there?: ElsewhereRun;
}

interface RunsProps {
  runs: AgentRun[];
  /** Made on another computer of the person: to read alone, since their branch, their card and their stop are over there. */
  elsewhere?: readonly ElsewhereRun[];
  plan: Roadmap | null;
  puts?: PutsInView | null;
  onStop: (run: AgentRun) => void;
  /** The run a press on the project's page led to: it is opened and brought into sight. */
  led?: string;
}

export function RunsBody({ runs, elsewhere = NONE, plan, puts = null, onStop, led }: RunsProps) {
  const all: Placed[] = [...runs.map((run): Placed => ({ run })), ...elsewhere.map((e): Placed => ({ run: e.run, there: e }))].sort((a, b) => b.run.started.localeCompare(a.run.started));
  const row = ({ run, there }: Placed, stands?: Stands) => (
    <RunRow
      key={`${there?.device ?? ""} ${run.id}`}
      run={run}
      there={there?.device_name}
      among={there ? elsewhere.filter((e) => e.device === there.device).map((e) => e.run) : runs}
      plan={plan}
      puts={there ? null : puts}
      onStop={onStop}
      stands={stands}
      led={!there && run.id === led}
    />
  );
  if (all.length <= FLAT) {
    if (!elsewhere.length) return <ul className="ow-runs" data-lm-stay="">{all.map((p) => row(p))}</ul>;
    // with some made on another computer they stand under their days
    const dayOf = (p: Placed) => new Date(p.run.started).toDateString();
    return (
      <div className="ow-stack" data-lm-stay="">
        {[...new Set(all.map(dayOf))].map((on) => (
          <section key={on} aria-label={day(on)}>
            <h4>{day(on)}</h4>
            <ul className="ow-runs">{all.filter((p) => dayOf(p) === on).map((p) => row(p))}</ul>
          </section>
        ))}
      </div>
    );
  }
  const of = (stands: Stands) => all.filter((p) => standsOf(p.run, !!p.there) === stands);
  return (
    <div className="ow-groups" data-lm-stay="">
      {STANDS.map((stands) => {
        const mine = of(stands);
        return mine.length ? <Group key={stands} stands={stands} n={mine.length} led={mine.findIndex((p) => !p.there && p.run.id === led)} rows={mine.map((p) => row(p, stands))} /> : null;
      })}
    </div>
  );
}

/** The runs that stand alike: the newest few, and how many more there are. */
function Group({ stands, n, rows, led }: { stands: Stands; n: number; rows: ReactNode[]; led: number }) {
  const few = stands === "yours" ? FEW_YOURS : FEW;
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (led >= few) setAll(true);
  }, [led, few]);
  // one left over is shown, not counted
  const shown = all || n <= few + 1 ? rows : rows.slice(0, few);
  return (
    <section className="ow-group" data-stands={stands} aria-label={t(`openwork.stands.${stands}`, { n })}>
      <h4>{t(`openwork.stands.${stands}`, { n })}</h4>
      {stands === "hers" ? <p className="ow-meta">{t("openwork.stands.hers.why")}</p> : null}
      <ul className="ow-runs">{shown}</ul>
      {n > few + 1 ? (
        <button type="button" className="ow-mini" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t("openwork.stands.fewer") : t("openwork.stands.rest", { n: n - few })}</button>
      ) : null}
    </section>
  );
}

/** `there`: the computer that made it, when that is another one. `among`: the runs its own words may name. `puts`: this
 *  computer's standing word, for a run made here. `stands`: its group says how it stands, so the row does not. */
function RunRow({ run, there, among: runs, plan, puts, onStop, stands, led }: { run: AgentRun; there?: string; among: readonly AgentRun[]; plan: Roadmap | null; puts: PutsInView | null; onStop: (run: AgentRun) => void; stands?: Stands; led: boolean }) {
  const ref = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(led);
  useEffect(() => {
    if (!led) return;
    setOpen(true);
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [led]);
  const titleOf = (run: AgentRun) => run.title ?? (plan ? inOrder(plan).find((g) => g.id === run.goal)?.title : undefined) ?? t("openwork.runs.dropped");
  const named = (ids: readonly string[] | undefined) => (ids ?? []).flatMap((id) => runs.find((r) => r.id === id) ?? []);
  const goals = (of: readonly AgentRun[]) => of.map((r) => isolated(titleOf(r))).join(comma());
  const untested = run.checks.filter((c) => c.tests === false); // passed, and tested nothing
  const tested = run.checks.filter((c) => c.tests !== false);
  const setup = run.setup ?? [];
  // where it stands in the line matters until its merge is decided
  const under_way = run.status === "running" || run.status === "review";
  const under = under_way ? named(run.builds_on).reverse() : [];
  const without = under_way ? named(run.left_out) : [];
  const off = under_way ? named(run.taken_off) : [];
  const first = under.find((r) => r.status === "review");

  const box = run.sandboxed ? t("openwork.runs.sandboxed") : <b className="ow-bare">{t("openwork.runs.unsandboxed")}</b>;
  const where = (
    <p className="ow-meta">
      {there ? <>{t("both.run.on", { name: there })} · </> : null}
      {agentName(run.agent)} · {stands ? null : <>{box} · </>}{t("openwork.runs.started", { when: ago(run.started) })}
      {run.night ? ` · ${t("openwork.runs.byItself")}` : ""}
      {run.continues ? ` · ${t("openwork.runs.continues")}` : ""}
    </p>
  );
  const checks = (
    <p className="ow-meta" title={[...setup, ...run.checks].map((c) => `${untested.includes(c) ? "–" : c.ok ? "✓" : "✗"} ${c.command}`).join("\n")}>
      {setup.length ? `${t("openwork.runs.setup", { ok: setup.filter((c) => c.ok).length, n: setup.length })} · ` : ""}
      {[
        tested.length ? t("openwork.runs.checks", { ok: tested.filter((c) => c.ok).length, n: tested.length }) : "",
        untested.length ? t("openwork.runs.untested", { commands: untested.map((c) => isolated(c.command)).join(comma()) }) : "",
      ]
        .filter(Boolean)
        .join(" · ") || t("openwork.runs.noChecks")}
    </p>
  );
  const line = (
    <>
      {run.hands?.length ? <p className="ow-meta">{t("openwork.runs.hands", { parts: run.hands.map(isolated).join(comma()) })}</p> : null}
      {under.length ? <Long className="ow-meta" words={t("openwork.runs.buildsOn", { goals: goals(under) })} /> : null}
      {without.length ? <p className="ow-meta">{t("openwork.runs.leftOut", { goals: goals(without) })}</p> : null}
      {off.length ? <p className="ow-meta">{t("openwork.runs.takenOff", { goals: goals(off) })}</p> : null}
    </>
  );
  /** What is not as it should be with it. */
  const wrong = (
    <>
      {run.reason ? (
        // why it did not get to a review, before the agent's own words about what it did
        <Long className="ow-warn" dir="auto" words={said(run.reason, run.reason_code)} />
      ) : null}
      {run.tests_gone?.length ? <p className="ow-warn">{t("openwork.runs.testsGone", { names: run.tests_gone.map(isolated).join(comma()) })}</p> : null}
      {run.restored?.length ? <p className="ow-warn">{t("openwork.runs.restored", { names: run.restored.map(isolated).join(comma()) })}</p> : null}
      {[...setup, ...run.checks]
        .filter((c) => !c.ok && (c.tail || c.already))
        .map((c, i) => (
          <FailedCommand key={`${i}:${c.command}`} check={c} told={run.reason_code?.code === "runs.check_failed_before" && run.reason_code.values?.command === c.command} />
        ))}
    </>
  );
  const remarks = (
    <>
      {run.objections?.map((still, i) => <Long key={i} className="ow-warn" words={t("runs.card.objection", { words: isolated(still) })} />)}
      {run.held_together ? <Long className="ow-warn" words={t("runs.card.objection", { words: isolated(run.held_together) })} /> : null}
      {run.yours?.length ? <p className="ow-meta">{t("openwork.runs.yours", { files: run.yours.map(isolated).join(comma()) })}</p> : null}
      {run.yours_gone?.length ? <p className="ow-warn">{t("openwork.runs.yoursGone", { lines: run.yours_gone.map(isolated).join(comma()) })}</p> : null}
    </>
  );
  const words = run.summary ? <Long className="ow-summary" dir="auto" words={t("openwork.runs.said", { words: run.summary })} /> : null;
  const waits = run.waits && run.status === "review" && !run.merging ? <Long className={stands === "hers" ? "ow-meta" : "ow-warn"} words={stands ? said(run.waits, run.waits_code) : t("openwork.runs.waits", { why: said(run.waits, run.waits_code) })} /> : null;
  const wasPut = run.by_word && run.status === "done" ? <p className="ow-meta">{byWord(run, puts)}</p> : null;
  // one she goes on with herself, and one that is in, say what they are and no more until they are opened
  const quiet = stands === "hers" || stands === "done";

  return (
    <li ref={ref} data-status={run.status} data-led={led ? "" : undefined}>
      <div className="ow-run__head">
        <span className="ow-goal__t" dir="auto">
          {titleOf(run)}
        </span>
        {stands && !(stands === "failed" && run.status === "stopped") ? null : (
          <span className="ow-status" data-status={run.status}>
            {t(`openwork.runs.status.${run.status}`)}
          </span>
        )}
      </div>
      {where}
      {stands ? null : <>{checks}{line}</>}
      {quiet ? null : wrong}
      {quiet ? null : stands ? <>{waits}{remarks}</> : <>{remarks}{words}</>}
      <details className="ow-details" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>{t("openwork.runs.details")}</summary>
        {stands ? (
          <div className="ow-stack">
            {quiet ? <>{wasPut}{waits}{wrong}{remarks}</> : null}
            <p className="ow-meta">{box}</p>
            {checks}
            {line}
            {words}
          </div>
        ) : null}
        <dl className="ow-how">
          <dt>{t("openwork.runs.details.branch")}</dt>
          <dd>
            <bdi dir="ltr" className="ow-code">
              {run.branch}
            </bdi>
          </dd>
          {run.committed ? (
            <>
              <dt>{t("openwork.runs.details.commit")}</dt>
              <dd>
                <bdi dir="ltr" className="ow-code">
                  {run.committed}
                </bdi>
              </dd>
            </>
          ) : null}
          {run.changed ? (
            <>
              <dt>{t("openwork.runs.details.lines")}</dt>
              <dd>{t("openwork.runs.changed", { n: run.changed.files, added: run.changed.added, removed: run.changed.removed })}</dd>
            </>
          ) : null}
        </dl>
      </details>
      {stands ? null : <>{wasPut}{waits}</>}
      {there && run.status === "review" ? <p className="ow-warn">{t("both.run.review", { name: there })}</p> : null}
      {!there && run.merging ? (
        <>
          <p className="ow-warn" role="status">
            {t(run.checks.some((c) => c.whole) ? "openwork.runs.merging.whole" : "openwork.runs.merging", { commands: [...(plan?.setup ?? []), ...(plan?.checks ?? [])].map(isolated).join(comma()) })}
          </p>
          <button type="button" className="ow-mini" onClick={() => onStop(run)}>
            {t("openwork.runs.stop")}
          </button>
        </>
      ) : null}
      {!run.merging && run.merged_checks?.some((c) => !c.ok) ? <MergedChecks checks={run.merged_checks.filter((c) => !c.ok)} /> : null}
      {!there && run.card && run.status === "review" && !run.merging && stands !== "hers" ? (
        <>
          {first || !stands ? <p className={stands ? "ow-meta" : "ow-warn"}>{first ? t("openwork.runs.mergeAfter", { goal: titleOf(first) }) : t("openwork.runs.merge")}</p> : null}
          <button type="button" className="ow-mini" onClick={() => openSheet(run.card)}>
            {t("openwork.act.merge")}
          </button>
        </>
      ) : null}
      {!there && run.status === "running" ? (
        <button type="button" className="ow-mini" onClick={() => onStop(run)}>
          {t("openwork.runs.stop")}
        </button>
      ) : null}
    </li>
  );
}
