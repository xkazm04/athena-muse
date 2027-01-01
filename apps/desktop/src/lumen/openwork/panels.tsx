// The work view's other panels: what tonight holds, the runs, what is left of the plans, and how she
// works (with the one consent the person gives by holding the button).

import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { AgentRun, CodingAgent, Containment, ElsewhereRun, Goal, NightAutonomy, NightGap, NightReport, PutsInView, Roadmap, RunCheck, Tonight, UsagePlan, UsageSetting } from "../../lib/contract";
import { clockOf, comma, dateFormat, lengthOf, numberFormat, stampOf } from "../locale/format";
import { said } from "../locale/said";
import { isolated, t } from "../locale/t";
import { ago, day, stamp } from "../places/load";
import { HoldButton } from "../shell/parts";
import { focusPanel, openSheet } from "../shell/state";
import { useUnplugged } from "../standing/Awake";
import { useStanding } from "../standing/state";
import { useWhole } from "../use/whole";
import { choice, numberOf, setting, type RoadmapHandle } from "./data";
import { Helping } from "./helping";
import { byWord, PutsIn, putsInWords, type PutsInHandle, viewOf } from "./putsin";
import { bare, inOrder, mayRun, withStatus } from "./model";

const AGENTS: readonly CodingAgent[] = ["claude_code", "codex"];

/** Unsandboxed runs are off, so nothing starts: said where a run is looked for, with the way to the consent. */
export function RunsOff() {
  return (
    <p className="ow-warn">
      {t("openwork.tonight.blocked")}{" "}
      <button type="button" className="lm-link" onClick={() => focusPanel("how")}>
        {t("openwork.off.turnOn")}
      </button>
    </p>
  );
}
const agentName = (a: CodingAgent) => t(`openwork.agent.${a}`);

/** A night hour as the reader's locale writes a time ("22:00", "10 PM"). */
const hour = (h: number) => dateFormat({ hour: "numeric", minute: "2-digit" }).format(new Date(2026, 0, 1, h));

export function TonightBody({
  plan,
  tonight,
  handle,
  closed,
  settings,
}: {
  plan: Roadmap;
  /** The daemon's answer; null while it is not read. */
  tonight: Tonight | null;
  handle: RoadmapHandle;
  closed: boolean;
  settings?: readonly UsageSetting[];
}) {
  const unplugged = useUnplugged(!closed && !!tonight?.runs.length);
  // the goals that do not fit step aside whole, counted, and read at L1
  const { ref, more } = useWhole<HTMLDivElement>("tonight", `${plan.goals.map((g) => g.id + g.status).join()}|${tonight?.runs.join()}|${tonight?.proposes.join()}|${unplugged}`);
  const goalsNamed = (ids: readonly string[]) => ids.flatMap((id) => plan.goals.find((g) => g.id === id) ?? []);
  const runs = goalsNamed(tonight?.runs ?? []);
  const proposes = goalsNamed(tonight?.proposes ?? []);
  const priorityOf = (g: Goal) => plan.priorities.find((p) => p.id === g.priority)?.title ?? "";
  const list = (goals: Goal[]) => (
    <ul className="ow-list">
      {goals.map((g) => (
        <li key={g.id} data-line="">
          <span dir="auto">{g.title}</span>
          <small dir="auto">{priorityOf(g)}</small>
        </li>
      ))}
    </ul>
  );
  return (
    <div ref={ref} className="ow-stack">
      <p className="ow-line">{t(`openwork.tonight.${plan.autonomy}`)}</p>
      {!closed && !mayRun(plan) ? <RunsOff /> : null}
      {tonight?.problem && !(tonight.problem_code?.code === "runs.not_agreed" && !mayRun(plan)) ? (
        <p className="ow-warn" dir="auto">
          {t("openwork.tonight.stopped", { why: said(tonight.problem, tonight.problem_code) })}
        </p>
      ) : unplugged ? (
        <p className="ow-warn">{t("standing.awake.battery")}</p>
      ) : null}
      {runs.length ? (
        <div className="lm-whole-group" data-line-group="">
          <h4>{plan.autonomy === "picks" ? t("openwork.tonight.picked") : t("openwork.tonight.queued")}</h4>
          {list(runs)}
        </div>
      ) : null}
      {proposes.length ? (
        // its head and Approve go with the last goal under it: nothing is approved unseen at L0
        <div className="lm-whole-group" data-line-group="">
          {/* the button heads what it approves: at 1366 x 768 a list of three would push it out of the panel */}
          <div className="ow-head-row">
            <h4>{t("openwork.tonight.proposed")}</h4>
            {closed ? null : (
              <button
                type="button"
                className="ow-mini"
                disabled={handle.saving}
                onClick={() => void handle.save({ goals: withStatus(plan.goals, new Set(proposes.map((g) => g.id)), "queued") }, true)}
              >
                {t("openwork.tonight.approve", { n: proposes.length })}
              </button>
            )}
          </div>
          {list(proposes)}
        </div>
      ) : null}
      {more}
      {tonight && !runs.length && !proposes.length ? <p className="ow-none">{plan.autonomy === "written" ? t("openwork.tonight.nothingQueued") : t("openwork.tonight.nothing")}</p> : null}
      <NightHours settings={settings}>
        {closed ? null : (
          <button type="button" className="lm-link" onClick={() => focusPanel("tonight")}>
            {t("openwork.tonight.change")}
          </button>
        )}
      </NightHours>
    </div>
  );
}

/** She starts goals by day too (ADR 0215): then nothing here waits for a night. */
export const byDay = (settings: readonly UsageSetting[] | undefined): boolean => settings?.some((s) => s.key === "runs_by_day" && (s.value ?? s.default) === true) ?? false;

/** The night's hours and how many runs it takes, once the settings are read. The number is every project's
 *  together, so what is listed above may wait for a later night. */
function NightHours({ settings, children }: { settings?: readonly UsageSetting[]; children?: ReactNode }) {
  const from = numberOf(settings, "night_from_hour");
  const to = numberOf(settings, "night_until_hour");
  const max = numberOf(settings, "night_max_runs");
  if (from === undefined || to === undefined || max === undefined) return null;
  const day = byDay(settings);
  return (
    <p className="ow-meta" data-line-first="">
      {day ? t("openwork.tonight.day", { from: hour(from), n: max }) : from === to ? t("openwork.tonight.never") : t("openwork.tonight.hours", { from: hour(from), to: hour(to), n: max })} {children}
    </p>
  );
}

const NIGHT_SETTINGS = ["night_from_hour", "night_until_hour", "night_max_runs", "awake_before_h"] as const;

/** One choice of a night setting: an hour of the day, a number of runs, or how many hours before. */
function nightChoice(key: (typeof NIGHT_SETTINGS)[number], n: number): string {
  if (key === "night_max_runs") return numberFormat().format(n);
  return key === "awake_before_h" ? numberFormat({ style: "unit", unit: "hour", unitDisplay: "long" }).format(n) : hour(n);
}

/** What a list offers of a range: each number up to 24, then ever rounder ones; and the one that is set. */
export function numbers(low: number, high: number, set: number): number[] {
  const all = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  return all.filter((n) => n <= 24 || n === set || n === high || n % (n <= 60 ? 5 : n <= 100 ? 10 : 25) === 0);
}

/** L1: the night's hours and number of runs, to change, within each setting's range; and, once she may keep
 *  the computer awake, from when. */
export function NightControls({ settings, closed, onSet }: { settings?: readonly UsageSetting[]; closed: boolean; onSet: (key: string, value: number) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const keeps = useStanding((s) => !!s.view?.awake.available && s.view.awake.answer === "yes");
  const day = byDay(settings);
  const set = (key: string, value: number) => {
    setBusy(true);
    void onSet(key, value).finally(() => setBusy(false));
  };
  return (
    <div className="ow-stack ow-controls">
      {closed
        ? null
        : NIGHT_SETTINGS.filter((key) => (key === "awake_before_h" ? keeps && !day : !day || key !== "night_until_hour")).map((key) => {
            const found = settings?.find((s) => s.key === key);
            const value = numberOf(settings, key);
            if (value === undefined || found?.min === undefined || found.max === undefined) return null;
            const low = found.min;
            const choices = numbers(low, found.max, value);
            return (
              <label key={key} className="ow-field">
                <span>{t(day && (key === "night_from_hour" || key === "night_max_runs") ? `openwork.tonight.day.${key}` : `openwork.tonight.set.${key}`)}</span>
                <select className="lm-pl-input" value={value} disabled={busy} onChange={(e) => set(key, Number(e.target.value))}>
                  {choices.map((n) => (
                    <option key={n} value={n}>
                      {nightChoice(key, n)}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
    </div>
  );
}

const GAPS = ["slept", "battery", "put", "screen", "kept", "stopped"] as const;
const DAY_MS = 24 * 3600 * 1000;

/** When nothing could run: a sentence for each cause, by its longest stretch. */
function gapLines(gaps: readonly NightGap[]): string[] {
  const length = (g: NightGap) => Date.parse(g.until) - Date.parse(g.since);
  return GAPS.flatMap((why) => {
    const mine = gaps.filter((g) => g.why === why).sort((a, b) => length(b) - length(a));
    const longest = mine[0];
    if (!longest) return [];
    const at = length(longest) > DAY_MS ? stampOf : clockOf; // days off: an hour alone would be last night's
    return [t(`openwork.night.gap.${why}`, { n: mine.length, from: at(longest.since), until: at(longest.until) })];
  });
}

/** What came of the last night (`day`: of the 24 hours that stand for one, where goals start by day too), above the runs: how they stand, or why nothing started, and how much of
 *  the night the computer slept through. */
export function LastNight({ report, runs, day }: { report: NightReport; runs: AgentRun[]; day: boolean }) {
  const mine = runs.filter((r) => report.runs.includes(r.id));
  const counted = (["review", "failed", "running", "done", "stopped"] as const).flatMap((status) => {
    const n = mine.filter((r) => r.status === status).length;
    return n ? [t(`openwork.night.${status}`, { n })] : [];
  });
  const gaps = gapLines(report.gaps ?? []);
  // with nothing started and nothing else to say, the sleep is why
  const why = report.problem ? said(report.problem, report.problem_code) : mine.length ? "" : (gaps.shift() ?? "");
  const left = report.night_min !== undefined && report.lost_min !== undefined ? report.night_min - report.lost_min : 0;
  // a run that did start and whose agent broke is not "one more that did not start"
  const code = report.problem_code?.code;
  const after = code === "runs.agent_failed" || code === "runs.no_start" ? (day ? "openwork.night.broke.day" : "openwork.night.broke") : "openwork.night.next";
  return (
    <div className="ow-night">
      <h4>{t(day ? "openwork.night.title.day" : "openwork.night.title")}</h4>
      {mine.length ? <p className="ow-meta">{[t("openwork.night.ran", { n: mine.length }), ...counted].join(" · ")}</p> : null}
      {why ? (
        <p className="ow-warn" dir="auto">
          {mine.length ? t(after, { why }) : t("openwork.night.none", { why })}
        </p>
      ) : null}
      {gaps.length || left ? (
        <p className="ow-meta">
          {[...gaps, left ? t(day ? "openwork.night.left.day" : "openwork.night.left", { left: lengthOf(left), night: lengthOf(report.night_min ?? 0) }) : ""].filter(Boolean).join(" ")}
        </p>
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

/** The runs, newest first. With some made on another computer of the person they stand together, under their days; those
 *  are there to read alone: their branch, their card and their stop are on that computer. */
export function RunsBody({ runs, elsewhere = NONE, plan, puts = null, onStop }: { runs: AgentRun[]; elsewhere?: readonly ElsewhereRun[]; plan: Roadmap | null; puts?: PutsInView | null; onStop: (run: AgentRun) => void }) {
  if (!elsewhere.length) return <RunList runs={runs} plan={plan} puts={puts} onStop={onStop} />;
  const all: Placed[] = [...runs.map((run) => ({ run })), ...elsewhere.map((e) => ({ run: e.run, there: e }))].sort((a, b) => b.run.started.localeCompare(a.run.started));
  const dayOf = (p: Placed) => new Date(p.run.started).toDateString();
  const days = [...new Set(all.map(dayOf))];
  return (
    <div className="ow-stack" data-lm-stay="">
      {days.map((on) => (
        <section key={on} aria-label={day(on)}>
          <h4>{day(on)}</h4>
          <ul className="ow-runs">
            {all
              .filter((p) => dayOf(p) === on)
              .map(({ run, there }) => (
                <RunRow
                  key={`${there?.device ?? ""} ${run.id}`}
                  run={run}
                  there={there?.device_name}
                  among={there ? elsewhere.filter((e) => e.device === there.device).map((e) => e.run) : runs}
                  plan={plan}
                  puts={there ? null : puts}
                  onStop={onStop}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface Placed {
  run: AgentRun;
  there?: ElsewhereRun;
}

/** `there`: the computer that made it, when that is another one. `among`: the runs its own words may name. `puts`: this
 *  computer's standing word, for a run made here. */
function RunRow({ run, there, among: runs, plan, puts, onStop }: { run: AgentRun; there?: string; among: readonly AgentRun[]; plan: Roadmap | null; puts: PutsInView | null; onStop: (run: AgentRun) => void }) {
  const titleOf = (run: AgentRun) => run.title ?? (plan ? inOrder(plan).find((g) => g.id === run.goal)?.title : undefined) ?? t("openwork.runs.dropped");
  const named = (ids: readonly string[] | undefined) => (ids ?? []).flatMap((id) => runs.find((r) => r.id === id) ?? []);
  const goals = (of: readonly AgentRun[]) => of.map((r) => isolated(titleOf(r))).join(comma());
  const untested = run.checks.filter((c) => c.tests === false); // passed, and tested nothing
  const tested = run.checks.filter((c) => c.tests !== false);
  const setup = run.setup ?? [];
  // where it stands in the line matters until its merge is decided
  const open = run.status === "running" || run.status === "review";
  const under = open ? named(run.builds_on).reverse() : [];
  const without = open ? named(run.left_out) : [];
  const off = open ? named(run.taken_off) : [];
  const first = under.find((r) => r.status === "review");
  return (
    <li data-status={run.status}>
      <div className="ow-run__head">
        <span className="ow-goal__t" dir="auto">
          {titleOf(run)}
        </span>
        <span className="ow-status" data-status={run.status}>
          {t(`openwork.runs.status.${run.status}`)}
        </span>
      </div>
      <p className="ow-meta">
        {there ? <>{t("both.run.on", { name: there })} · </> : null}
        {agentName(run.agent)} · {run.sandboxed ? t("openwork.runs.sandboxed") : <b className="ow-bare">{t("openwork.runs.unsandboxed")}</b>} · {t("openwork.runs.started", { when: ago(run.started) })}
        {run.night ? ` · ${t("openwork.runs.byItself")}` : ""}
        {run.continues ? ` · ${t("openwork.runs.continues")}` : ""}
      </p>
      <p className="ow-meta" title={[...setup, ...run.checks].map((c) => `${untested.includes(c) ? "–" : c.ok ? "✓" : "✗"} ${c.command}`).join("\n")}>
        {setup.length ? `${t("openwork.runs.setup", { ok: setup.filter((c) => c.ok).length, n: setup.length })} · ` : ""}
        {[
          tested.length ? t("openwork.runs.checks", { ok: tested.filter((c) => c.ok).length, n: tested.length }) : "",
          untested.length ? t("openwork.runs.untested", { commands: untested.map((c) => isolated(c.command)).join(comma()) }) : "",
        ]
          .filter(Boolean)
          .join(" · ") || t("openwork.runs.noChecks")}
      </p>
      {run.hands?.length ? <p className="ow-meta">{t("openwork.runs.hands", { parts: run.hands.map(isolated).join(comma()) })}</p> : null}
      {under.length ? <p className="ow-meta">{t("openwork.runs.buildsOn", { goals: goals(under) })}</p> : null}
      {without.length ? <p className="ow-meta">{t("openwork.runs.leftOut", { goals: goals(without) })}</p> : null}
      {off.length ? <p className="ow-meta">{t("openwork.runs.takenOff", { goals: goals(off) })}</p> : null}
      {run.reason ? (
        // why it did not get to a review, before the agent's own words about what it did
        <p className="ow-warn" dir="auto">
          {said(run.reason, run.reason_code)}
        </p>
      ) : null}
      {run.tests_gone?.length ? <p className="ow-warn">{t("openwork.runs.testsGone", { names: run.tests_gone.map(isolated).join(comma()) })}</p> : null}
      {run.restored?.length ? <p className="ow-warn">{t("openwork.runs.restored", { names: run.restored.map(isolated).join(comma()) })}</p> : null}
      {[...setup, ...run.checks]
        .filter((c) => !c.ok && (c.tail || c.already))
        .map((c, i) => (
          <FailedCommand key={`${i}:${c.command}`} check={c} told={run.reason_code?.code === "runs.check_failed_before" && run.reason_code.values?.command === c.command} />
        ))}
      {run.objections?.map((still, i) => (
        <p key={i} className="ow-warn">
          {t("runs.card.objection", { words: isolated(still) })}
        </p>
      ))}
      {run.held_together ? <p className="ow-warn">{t("runs.card.objection", { words: isolated(run.held_together) })}</p> : null}
      {run.yours?.length ? <p className="ow-meta">{t("openwork.runs.yours", { files: run.yours.map(isolated).join(comma()) })}</p> : null}
      {run.yours_gone?.length ? <p className="ow-warn">{t("openwork.runs.yoursGone", { lines: run.yours_gone.map(isolated).join(comma()) })}</p> : null}
      {run.summary ? (
        <p className="ow-summary" dir="auto" title={run.summary}>
          {t("openwork.runs.said", { words: run.summary })}
        </p>
      ) : null}
      <details className="ow-details">
        <summary>{t("openwork.runs.details")}</summary>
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
      {run.by_word && run.status === "done" ? <p className="ow-meta">{byWord(run, puts)}</p> : null}
      {run.waits && run.status === "review" && !run.merging ? <p className="ow-warn">{t("openwork.runs.waits", { why: said(run.waits, run.waits_code) })}</p> : null}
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
      {!there && run.card && run.status === "review" && !run.merging ? (
        <>
          <p className="ow-warn">{first ? t("openwork.runs.mergeAfter", { goal: titleOf(first) }) : t("openwork.runs.merge")}</p>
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

function RunList({ runs, plan, puts, onStop }: { runs: AgentRun[]; plan: Roadmap | null; puts: PutsInView | null; onStop: (run: AgentRun) => void }) {
  return (
    <ul className="ow-runs" data-lm-stay="">
      {runs.map((run) => (
        <RunRow key={run.id} run={run} among={runs} plan={plan} puts={puts} onStop={onStop} />
      ))}
    </ul>
  );
}

export function PlansBody({ plans, settings }: { plans: UsagePlan[]; settings: readonly UsageSetting[] }) {
  const near = choice(settings, "limit_near", "pause");
  const line = near === "switch" ? "openwork.plans.switch" : near === "essential" ? "openwork.plans.essential" : "openwork.plans.pause";
  const stop = setting(settings, "limit_stop_pct", 80);
  return (
    <div className="ow-stack">
      {plans.map((plan) => (
        <section key={plan.source} className="ow-plan" aria-label={plan.label}>
          <h4 dir="auto">{plan.label}</h4>
          {plan.windows.map((w) => (
            <div key={w.id} className="ow-window">
              <span>{w.label}</span>
              <b>{w.used_pct === undefined ? t("openwork.plans.unknown") : t("openwork.plans.used", { pct: Math.round(w.used_pct) })}</b>
              <i className="ow-meter" aria-hidden="true" data-near={w.used_pct !== undefined && w.used_pct >= stop ? "" : undefined}>
                <i style={{ inlineSize: `${Math.min(100, Math.max(0, w.used_pct ?? 0))}%` }} />
              </i>
              {w.resets_at ? <small>{t("openwork.plans.resets", { when: stamp(w.resets_at) })}</small> : null}
            </div>
          ))}
          {plan.state !== "ok" ? <p className="ow-meta">{plan.reason ?? t("openwork.plans.notRead")}</p> : null}
        </section>
      ))}
      <p className="ow-meta">{t(line, { pct: stop })}</p>
    </div>
  );
}

/** What she does with nobody there: at night, or whenever there is room. */
const ownWord = (settings: readonly UsageSetting[] | undefined) => t(byDay(settings) ? "openwork.how.night.day" : "openwork.how.night");

const containmentWords = (plan: Roadmap) =>
  plan.containment === "sandbox" ? t(bare(plan) ? "openwork.how.open.row" : "openwork.how.sandbox") : plan.unsandboxed_agreed ? t("openwork.how.consent.on") : t("openwork.how.consent.off");

// one line each, cut at the panel's edge: the whole command is in its title and one level in
const oneLines = (commands: string[]) =>
  commands.map((command) => (
    <bdi dir="ltr" className="ow-code ow-oneline" title={command} key={command}>
      {command}
    </bdi>
  ));

/** The roadmap's setup or checks, to change: each command whole, with its removal, and a line for one more.
 *  `own`: the checks may be the project's own tests while no command is named (ADR 0105). */
export function Commands({
  legend,
  none,
  add,
  commands,
  own,
  off,
  closed,
  save,
}: {
  legend: string;
  none: string;
  add: string;
  commands: string[];
  own?: { on: boolean; set: (on: boolean) => void };
  off: boolean;
  closed: boolean;
  save: (next: string[]) => Promise<boolean>;
}) {
  const [command, setCommand] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const words = command.trim();
    if (!words || off) return;
    void save([...commands, words]).then((ok) => ok && setCommand(""));
  };
  const ownWords = t("openwork.how.checks.own");
  const rows: { name: string; shown: ReactNode; remove: () => void }[] = commands.length
    ? commands.map((c) => ({
        name: c,
        shown: (
          <bdi dir="ltr" className="ow-code">
            {c}
          </bdi>
        ),
        remove: () => void save(commands.filter((x) => x !== c)),
      }))
    : own?.on
      ? [{ name: ownWords, shown: <span>{ownWords}</span>, remove: () => own.set(false) }]
      : [];
  return (
    <fieldset className="ow-field">
      <legend>{legend}</legend>
      {rows.length ? (
        <ul className="ow-checks">
          {rows.map(({ name, shown, remove }) => (
            <li key={name}>
              {shown}
              {closed ? null : (
                <button type="button" className="ow-x" disabled={off} aria-label={t("openwork.how.checks.remove", { name })} onClick={remove}>
                  <span aria-hidden="true">×</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="ow-meta">{none}</p>
          {own && !closed ? (
            <button type="button" className="lm-link" disabled={off} onClick={() => own.set(true)}>
              {t("openwork.how.checks.own.use")}
            </button>
          ) : null}
        </>
      )}
      {closed ? null : (
        <form className="ow-form" onSubmit={submit}>
          <input className="lm-pl-input" dir="ltr" maxLength={500} aria-label={add} placeholder={add} value={command} onChange={(e) => setCommand(e.target.value)} />
          <button type="submit" className="ow-mini" disabled={off || !command.trim()}>
            {t("openwork.roadmap.add")}
          </button>
        </form>
      )}
    </fieldset>
  );
}

/** L0: how she works, in a few short rows. */
export function HowSummary({ plan, puts = null, plans = false, settings }: { plan: Roadmap; puts?: PutsInView | null; plans?: boolean; settings?: readonly UsageSetting[] }) {
  return (
    <>
    <dl className="ow-how">
      <dt>{ownWord(settings)}</dt>
      <dd>{t(`openwork.how.night.${plan.autonomy}`)}</dd>
      <dt>{t("openwork.how.containment")}</dt>
      <dd data-warn={mayRun(plan) ? undefined : ""}>{containmentWords(plan)}</dd>
      {puts ? (
        <>
          <dt>{t("openwork.puts.row")}</dt>
          <dd dir="auto" data-warn={puts.given && puts.reason ? "" : undefined}>
            {putsInWords(puts)}
          </dd>
        </>
      ) : null}
      <dt>{t("openwork.how.agents")}</dt>
      <dd>{plan.agents.length ? plan.agents.map(agentName).join(" · ") : t("openwork.how.agents.none")}</dd>
      {plan.setup.length ? (
        <>
          <dt>{t("openwork.how.setup")}</dt>
          <dd>{oneLines(plan.setup)}</dd>
        </>
      ) : null}
      {plan.second_reader ? (
        <>
          <dt>{t("openwork.how.reader")}</dt>
          <dd>
            {agentName(plan.second_reader.agent)}
            {plan.second_reader.model ? <bdi> {plan.second_reader.model}</bdi> : null}
          </dd>
        </>
      ) : null}
      <dt>{t("openwork.how.checks")}</dt>
      <dd>{plan.checks.length ? oneLines(plan.checks) : plan.own_tests ? t("openwork.how.checks.own") : t("openwork.how.checks.none")}</dd>
    </dl>
    {plans ? (
      <button type="button" className="lm-link" onClick={() => focusPanel("plans")}>
        {t("openwork.how.plans")}
      </button>
    ) : null}
    </>
  );
}

/** A sandboxed project's one exception (ADR 0215): Claude Code, which no sandbox here can hold. Given by a hold on what
 *  it means, taken back with one press; and to be taken back for as long as it stands, also where it is of no use just now. */
function OpenAgents({ plan, handle, closed, off }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean; off: boolean }) {
  const given = !!plan.open_agents;
  if (!given && (closed || !plan.agents.includes("claude_code"))) return <p className="ow-meta">{t("openwork.sign.sandboxNote")}</p>;
  return (
    <>
      {plan.containment === "sandbox" ? <p className="ow-meta">{t("openwork.how.open.codex")}</p> : null}
      <div className="ow-consent" role="group" aria-label={t("openwork.how.open")}>
        <p>{t("openwork.how.open.consent")}</p>
        <p className="ow-meta" role="status">
          {t(given ? (bare(plan) ? "openwork.how.open.on" : "openwork.how.open.stands") : "openwork.how.open.off")}
        </p>
        {closed ? null : given ? (
          <button type="button" className="ow-mini" disabled={off} onClick={() => void handle.save({ open_agents: false }, true)}>
            {t("openwork.how.open.stop")}
          </button>
        ) : (
          <HoldButton disabled={off} onDone={() => handle.save({ open_agents: true })}>
            {t("openwork.how.open.hold")}
          </HoldButton>
        )}
      </div>
    </>
  );
}

/** She writes further goals when few are left (ADR 0216): of use only where she picks. It can be turned off in any case. */
function Refills({ plan, handle, closed, off, settings }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean; off: boolean; settings?: readonly UsageSetting[] }) {
  const on = !!plan.refills;
  const picks = plan.autonomy === "picks";
  const below = numberOf(settings, "refill_below");
  const id = useId();
  if (closed && !on) return null;
  return (
    <fieldset className="ow-field">
      <legend>{t("openwork.refills.title")}</legend>
      <div className="ow-agent">
        <label>
          <input type="checkbox" role="switch" aria-describedby={id} checked={on} disabled={off || (!on && !picks)} onChange={() => void handle.save({ refills: !on }, true)} />
          <span>{t("openwork.refills")}</span>
        </label>
      </div>
      <p id={id} className="ow-meta">
        {below === undefined ? t("openwork.refills.what") : t("openwork.refills.what.n", { n: below })}
        {picks ? null : <b className="ow-bare"> {t("openwork.refills.picks", { night: ownWord(settings), picks: t("openwork.how.night.picks") })}</b>}
      </p>
    </fieldset>
  );
}

/** What a second reader holds against finished work she has mended herself (ADR 0239): of use only while that work goes in by the word. */
function Mends({ plan, handle, closed, off, given }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean; off: boolean; given: boolean }) {
  const on = !!plan.mends;
  const id = useId();
  if (!on && (closed || !given)) return null;
  return (
    <fieldset className="ow-field">
      <legend>{t("openwork.mends.title")}</legend>
      <div className="ow-agent">
        <label>
          <input type="checkbox" role="switch" aria-describedby={id} checked={on} disabled={off} onChange={() => void handle.save({ mends: !on }, true)} />
          <span>{t("openwork.mends")}</span>
        </label>
      </div>
      <p id={id} className="ow-meta">
        {t("openwork.mends.what")}
      </p>
    </fieldset>
  );
}

/** L1: the same, to change. */
export function HowControls({ space, plan, handle, puts, closed, settings }: { space: string; plan: Roadmap; handle: RoadmapHandle; puts: PutsInHandle; closed: boolean; settings?: readonly UsageSetting[] }) {
  const off = closed || handle.saving;
  const toggle = (agent: CodingAgent) => void handle.save({ agents: plan.agents.includes(agent) ? plan.agents.filter((a) => a !== agent) : [...plan.agents, agent] }, true);
  return (
    <div className="ow-stack ow-controls">
      <label className="ow-field">
        <span>{ownWord(settings)}</span>
        <select className="lm-pl-input" value={plan.autonomy} disabled={off} onChange={(e) => void handle.save({ autonomy: e.target.value as NightAutonomy }, true)}>
          {(["picks", "approves", "written"] as const).map((v) => (
            <option key={v} value={v}>
              {t(`openwork.how.night.${v}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="ow-field">
        <span>{t("openwork.how.containment")}</span>
        <select className="lm-pl-input" value={plan.containment} disabled={off} onChange={(e) => void handle.save({ containment: e.target.value as Containment }, true)}>
          <option value="none">{t("openwork.how.none")}</option>
          <option value="sandbox">{t("openwork.how.sandbox")}</option>
        </select>
      </label>
      {plan.containment === "none" ? (
        <div className="ow-consent">
          <p>{t("openwork.how.consent")}</p>
          <p className="ow-meta" role="status">
            {plan.unsandboxed_agreed ? t("openwork.how.consent.on") : t("openwork.how.consent.off")}
          </p>
          {closed ? null : plan.unsandboxed_agreed ? (
            <button type="button" className="ow-mini" disabled={off} onClick={() => void handle.save({ unsandboxed_agreed: false }, true)}>
              {t("openwork.how.consent.turnOff")}
            </button>
          ) : (
            <HoldButton disabled={off} onDone={() => handle.save({ unsandboxed_agreed: true })}>
              {t("openwork.how.consent.turnOn")}
            </HoldButton>
          )}
        </div>
      ) : null}
      {plan.containment === "sandbox" || plan.open_agents ? <OpenAgents plan={plan} handle={handle} closed={closed} off={off} /> : null}
      {plan.folder ? <PutsIn space={space} handle={puts} closed={closed} bare={bare(plan)} /> : null}
      {plan.folder ? <Mends plan={plan} handle={handle} closed={closed} off={off} given={!!viewOf(puts)?.given} /> : null}
      {plan.folder ? <Refills plan={plan} handle={handle} closed={closed} off={off} settings={settings} /> : null}
      <fieldset className="ow-field">
        <legend>{t("openwork.how.agents")}</legend>
        {AGENTS.map((a) => (
          <div key={a} className="ow-agent">
            <label>
              <input type="checkbox" checked={plan.agents.includes(a)} disabled={off} onChange={() => toggle(a)} />
              <span>{agentName(a)}</span>
            </label>
            {plan.agents.indexOf(a) > 0 && !closed ? (
              <button type="button" className="lm-link" disabled={off} onClick={() => void handle.save({ agents: [a, ...plan.agents.filter((x) => x !== a)] }, true)}>
                {t("openwork.how.agents.prefer")}
              </button>
            ) : null}
          </div>
        ))}
      </fieldset>
      <Commands legend={t("openwork.how.setup")} none={t("openwork.how.setup.none")} add={t("openwork.how.setup.add")} commands={plan.setup} off={off} closed={closed} save={(setup) => handle.save({ setup }, true)} />
      <Commands legend={t("openwork.how.checks")} none={t("openwork.how.checks.none")} add={t("openwork.how.checks.add")} commands={plan.checks} own={plan.folder ? { on: !!plan.own_tests, set: (own_tests) => void handle.save({ own_tests }, true) } : undefined} off={off} closed={closed} save={(checks) => handle.save({ checks }, true)} />
      {plan.folder ? <Helping space={space} closed={closed} settings={settings} /> : null}
    </div>
  );
}
