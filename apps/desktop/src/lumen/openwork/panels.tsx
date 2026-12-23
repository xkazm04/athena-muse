// The work view's other panels: what tonight holds, the runs, what is left of the plans, and how she
// works (with the one consent the person gives by holding the button).

import { useState, type FormEvent } from "react";
import type { AgentRun, CodingAgent, Containment, Goal, NightAutonomy, Roadmap, RunCheck, UsagePlan, UsageSetting } from "../../lib/contract";
import { dateFormat } from "../locale/format";
import { said } from "../locale/said";
import { isolated, t } from "../locale/t";
import { ago, stamp } from "../places/load";
import { HoldButton } from "../shell/parts";
import { focusPanel, openSheet } from "../shell/state";
import { useWhole } from "../use/whole";
import { choice, setting, type RoadmapHandle } from "./data";
import { inOrder, mayRun, tonight, withStatus } from "./model";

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

export function TonightBody({ plan, handle, closed, settings }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean; settings?: readonly UsageSetting[] }) {
  const max = setting(settings, "night_max_runs", 3);
  const night = tonight(plan, max);
  // the goals that do not fit step aside whole, counted, and read at L1
  const { ref, more } = useWhole<HTMLDivElement>("tonight", plan);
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
      <p className="ow-line">{t(`openwork.tonight.${night.mode}`)}</p>
      {!closed && !mayRun(plan) ? <RunsOff /> : null}
      {night.runs.length ? (
        <div className="lm-whole-group" data-line-group="">
          <h4>{night.mode === "picks" ? t("openwork.tonight.picked") : t("openwork.tonight.queued")}</h4>
          {list(night.runs)}
        </div>
      ) : null}
      {night.proposes.length ? (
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
                onClick={() => void handle.save({ goals: withStatus(plan.goals, new Set(night.proposes.map((g) => g.id)), "queued") }, true)}
              >
                {t("openwork.tonight.approve", { n: night.proposes.length })}
              </button>
            )}
          </div>
          {list(night.proposes)}
        </div>
      ) : null}
      {more}
      {!night.runs.length && !night.proposes.length ? <p className="ow-none">{night.mode === "written" ? t("openwork.tonight.nothingQueued") : t("openwork.tonight.nothing")}</p> : null}
      <p className="ow-meta" data-line-first="">
        {t("openwork.tonight.hours", { from: hour(setting(settings, "night_from_hour", 22)), to: hour(setting(settings, "night_until_hour", 6)), n: max })}
      </p>
    </div>
  );
}

/** A setup command or check that did not pass: whether it failed before the agent did anything, and the end
 *  of what it printed, folded. Those are the command's own words, shown as plain text and nothing else. */
function FailedCommand({ check }: { check: RunCheck }) {
  return (
    <div className="ow-failed">
      {check.already ? <p className="ow-warn">{t("openwork.runs.already", { command: isolated(check.command) })}</p> : null}
      {check.tail ? (
        <details>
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

export function RunsBody({ runs, plan, onStop }: { runs: AgentRun[]; plan: Roadmap | null; onStop: (run: AgentRun) => void }) {
  const titleOf = (run: AgentRun) => (plan ? inOrder(plan).find((g) => g.id === run.goal)?.title : undefined) ?? run.branch;
  return (
    <ul className="ow-runs" data-lm-stay="">
      {runs.map((run) => {
        const ok = run.checks.filter((c) => c.ok).length;
        const setup = run.setup ?? [];
        return (
          <li key={run.id} data-status={run.status}>
            <div className="ow-run__head">
              <span className="ow-goal__t" dir="auto">
                {titleOf(run)}
              </span>
              <span className="ow-status" data-status={run.status}>
                {t(`openwork.runs.status.${run.status}`)}
              </span>
            </div>
            <p className="ow-meta">
              {agentName(run.agent)} · {run.sandboxed ? t("openwork.runs.sandboxed") : <b className="ow-bare">{t("openwork.runs.unsandboxed")}</b>} · {t("openwork.runs.started", { when: ago(run.started) })}
            </p>
            <p className="ow-meta">
              <bdi dir="ltr" className="ow-code">
                {run.branch}
              </bdi>
            </p>
            <p className="ow-meta" title={[...setup, ...run.checks].map((c) => `${c.ok ? "✓" : "✗"} ${c.command}`).join("\n")}>
              {setup.length ? `${t("openwork.runs.setup", { ok: setup.filter((c) => c.ok).length, n: setup.length })} · ` : ""}
              {run.checks.length ? t("openwork.runs.checks", { ok, n: run.checks.length }) : t("openwork.runs.noChecks")}
              {run.changed ? ` · ${t("openwork.runs.changed", { n: run.changed.files, added: run.changed.added, removed: run.changed.removed })}` : ""}
            </p>
            {run.reason ? (
              // why it did not get to a review, before the agent's own words about what it did
              <p className="ow-warn" dir="auto">
                {said(run.reason, run.reason_code)}
              </p>
            ) : null}
            {[...setup, ...run.checks]
              .filter((c) => !c.ok && (c.tail || c.already))
              .map((c, i) => (
                <FailedCommand key={`${i}:${c.command}`} check={c} />
              ))}
            {run.committed ? (
              // hers, above the agent's own words: the agent works before she commits, and may say otherwise
              <p className="ow-meta">
                {t("openwork.runs.committed")}{" "}
                <bdi dir="ltr" className="ow-code">
                  {run.committed}
                </bdi>
              </p>
            ) : null}
            {run.summary ? (
              <p className="ow-summary" dir="auto" title={run.summary}>
                {t("openwork.runs.said", { words: run.summary })}
              </p>
            ) : null}
            {run.card && run.status === "review" ? (
              <>
                <p className="ow-warn">{t("openwork.runs.merge")}</p>
                <button type="button" className="ow-mini" onClick={() => openSheet(run.card)}>
                  {t("openwork.act.merge")}
                </button>
              </>
            ) : null}
            {run.status === "running" ? (
              <button type="button" className="ow-mini" onClick={() => onStop(run)}>
                {t("openwork.runs.stop")}
              </button>
            ) : null}
          </li>
        );
      })}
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

const containmentWords = (plan: Roadmap) =>
  plan.containment === "sandbox" ? t("openwork.how.sandbox") : plan.unsandboxed_agreed ? t("openwork.how.consent.on") : t("openwork.how.consent.off");

// one line each, cut at the panel's edge: the whole command is in its title and one level in
const oneLines = (commands: string[]) =>
  commands.map((command) => (
    <bdi dir="ltr" className="ow-code ow-oneline" title={command} key={command}>
      {command}
    </bdi>
  ));

/** The roadmap's setup or checks, to change: each command whole, with its removal, and a line for one more. */
function Commands({
  legend,
  none,
  add,
  commands,
  off,
  closed,
  save,
}: {
  legend: string;
  none: string;
  add: string;
  commands: string[];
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
  return (
    <fieldset className="ow-field">
      <legend>{legend}</legend>
      {commands.length ? (
        <ul className="ow-checks">
          {commands.map((c) => (
            <li key={c}>
              <bdi dir="ltr" className="ow-code">
                {c}
              </bdi>
              {closed ? null : (
                <button type="button" className="ow-x" disabled={off} aria-label={t("openwork.how.checks.remove", { name: c })} onClick={() => void save(commands.filter((x) => x !== c))}>
                  <span aria-hidden="true">×</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ow-meta">{none}</p>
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
export function HowSummary({ plan }: { plan: Roadmap }) {
  return (
    <dl className="ow-how">
      <dt>{t("openwork.how.night")}</dt>
      <dd>{t(`openwork.how.night.${plan.autonomy}`)}</dd>
      <dt>{t("openwork.how.containment")}</dt>
      <dd data-warn={mayRun(plan) ? undefined : ""}>{containmentWords(plan)}</dd>
      <dt>{t("openwork.how.agents")}</dt>
      <dd>{plan.agents.length ? plan.agents.map(agentName).join(" · ") : t("openwork.how.agents.none")}</dd>
      {plan.setup.length ? (
        <>
          <dt>{t("openwork.how.setup")}</dt>
          <dd>{oneLines(plan.setup)}</dd>
        </>
      ) : null}
      <dt>{t("openwork.how.checks")}</dt>
      <dd>{plan.checks.length ? oneLines(plan.checks) : t("openwork.how.checks.none")}</dd>
    </dl>
  );
}

/** L1: the same, to change. */
export function HowControls({ plan, handle, closed }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean }) {
  const off = closed || handle.saving;
  const toggle = (agent: CodingAgent) => void handle.save({ agents: plan.agents.includes(agent) ? plan.agents.filter((a) => a !== agent) : [...plan.agents, agent] }, true);
  return (
    <div className="ow-stack ow-controls">
      <label className="ow-field">
        <span>{t("openwork.how.night")}</span>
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
      ) : (
        <p className="ow-meta">{t("openwork.sign.sandboxNote")}</p>
      )}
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
      <Commands legend={t("openwork.how.checks")} none={t("openwork.how.checks.none")} add={t("openwork.how.checks.add")} commands={plan.checks} off={off} closed={closed} save={(checks) => handle.save({ checks }, true)} />
    </div>
  );
}
