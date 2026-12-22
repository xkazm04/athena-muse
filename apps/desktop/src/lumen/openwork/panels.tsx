// The work view's other panels: what tonight holds, the runs, what is left of the plans, and how she
// works (with the one consent the person gives by holding the button).

import { useState, type FormEvent } from "react";
import type { AgentRun, CodingAgent, Containment, Goal, NightAutonomy, Roadmap, UsagePlan, UsageSetting } from "../../lib/contract";
import { dateFormat } from "../locale/format";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { ago, stamp } from "../places/load";
import { HoldButton } from "../shell/parts";
import { choice, setting, type RoadmapHandle } from "./data";
import { inOrder, mayRun, tonight, withStatus } from "./model";

const AGENTS: readonly CodingAgent[] = ["claude_code", "codex"];
const agentName = (a: CodingAgent) => t(`openwork.agent.${a}`);

/** A night hour as the reader's locale writes a time ("22:00", "10 PM"). */
const hour = (h: number) => dateFormat({ hour: "numeric", minute: "2-digit" }).format(new Date(2026, 0, 1, h));

export function TonightBody({ plan, handle, closed, settings }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean; settings?: readonly UsageSetting[] }) {
  const max = setting(settings, "night_max_runs", 3);
  const night = tonight(plan, max);
  const priorityOf = (g: Goal) => plan.priorities.find((p) => p.id === g.priority)?.title ?? "";
  const list = (goals: Goal[]) => (
    <ul className="ow-list">
      {goals.map((g) => (
        <li key={g.id}>
          <span dir="auto">{g.title}</span>
          <small dir="auto">{priorityOf(g)}</small>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="ow-stack">
      <p className="ow-line">{t(`openwork.tonight.${night.mode}`)}</p>
      {!closed && !mayRun(plan) ? (
        <p className="ow-warn" role="status">
          {t("openwork.tonight.blocked")}
        </p>
      ) : null}
      {night.runs.length ? (
        <>
          <h4>{night.mode === "picks" ? t("openwork.tonight.picked") : t("openwork.tonight.queued")}</h4>
          {list(night.runs)}
        </>
      ) : null}
      {night.proposes.length ? (
        <>
          <h4>{t("openwork.tonight.proposed")}</h4>
          {list(night.proposes)}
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
        </>
      ) : null}
      {!night.runs.length && !night.proposes.length ? <p className="ow-none">{night.mode === "written" ? t("openwork.tonight.nothingQueued") : t("openwork.tonight.nothing")}</p> : null}
      <p className="ow-meta">{t("openwork.tonight.hours", { from: hour(setting(settings, "night_from_hour", 22)), to: hour(setting(settings, "night_until_hour", 6)), n: max })}</p>
    </div>
  );
}

export function RunsBody({ runs, plan, onStop }: { runs: AgentRun[]; plan: Roadmap | null; onStop: (run: AgentRun) => void }) {
  const titleOf = (run: AgentRun) => (plan ? inOrder(plan).find((g) => g.id === run.goal)?.title : undefined) ?? run.branch;
  return (
    <ul className="ow-runs" data-lm-stay="">
      {runs.map((run) => {
        const ok = run.checks.filter((c) => c.ok).length;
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
            <p className="ow-meta" title={run.checks.map((c) => `${c.ok ? "✓" : "✗"} ${c.command}`).join("\n")}>
              {run.checks.length ? t("openwork.runs.checks", { ok, n: run.checks.length }) : t("openwork.runs.noChecks")}
              {run.changed ? ` · ${t("openwork.runs.changed", { n: run.changed.files, added: run.changed.added, removed: run.changed.removed })}` : ""}
            </p>
            {run.reason ? (
              // why it did not get to a review, before the agent's own words about what it did
              <p className="ow-warn" dir="auto">
                {said(run.reason, run.reason_code)}
              </p>
            ) : null}
            {run.summary ? (
              <p className="ow-summary" dir="auto" title={run.summary}>
                {run.summary}
              </p>
            ) : null}
            {run.card && run.status === "review" ? <p className="ow-warn">{t("openwork.runs.merge")}</p> : null}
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

/** L0: how she works, in four short rows. */
export function HowSummary({ plan }: { plan: Roadmap }) {
  return (
    <dl className="ow-how">
      <dt>{t("openwork.how.night")}</dt>
      <dd>{t(`openwork.how.night.${plan.autonomy}`)}</dd>
      <dt>{t("openwork.how.containment")}</dt>
      <dd data-warn={mayRun(plan) ? undefined : ""}>{containmentWords(plan)}</dd>
      <dt>{t("openwork.how.agents")}</dt>
      <dd>{plan.agents.length ? plan.agents.map(agentName).join(" · ") : t("openwork.how.agents.none")}</dd>
      <dt>{t("openwork.how.checks")}</dt>
      <dd>
        {plan.checks.length ? (
          // one line each, cut at the panel's edge: the whole command is in its title and one level in
          plan.checks.map((command) => (
            <bdi dir="ltr" className="ow-code ow-oneline" title={command} key={command}>
              {command}
            </bdi>
          ))
        ) : (
          t("openwork.how.checks.none")
        )}
      </dd>
    </dl>
  );
}

/** L1: the same, to change. */
export function HowControls({ plan, handle, closed }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean }) {
  const [command, setCommand] = useState("");
  const off = closed || handle.saving;
  const toggle = (agent: CodingAgent) => void handle.save({ agents: plan.agents.includes(agent) ? plan.agents.filter((a) => a !== agent) : [...plan.agents, agent] }, true);
  const addCheck = (e: FormEvent) => {
    e.preventDefault();
    const words = command.trim();
    if (!words || off) return;
    void handle.save({ checks: [...plan.checks, words] }).then((ok) => ok && setCommand(""));
  };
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
      <fieldset className="ow-field">
        <legend>{t("openwork.how.checks")}</legend>
        {plan.checks.length ? (
          <ul className="ow-checks">
            {plan.checks.map((c) => (
              <li key={c}>
                <bdi dir="ltr" className="ow-code">
                  {c}
                </bdi>
                {closed ? null : (
                  <button type="button" className="ow-x" disabled={off} aria-label={t("openwork.how.checks.remove", { name: c })} onClick={() => void handle.save({ checks: plan.checks.filter((x) => x !== c) }, true)}>
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="ow-meta">{t("openwork.how.checks.none")}</p>
        )}
        {closed ? null : (
          <form className="ow-form" onSubmit={addCheck}>
            <input className="lm-pl-input" dir="ltr" maxLength={500} aria-label={t("openwork.how.checks.add")} placeholder={t("openwork.how.checks.add")} value={command} onChange={(e) => setCommand(e.target.value)} />
            <button type="submit" className="ow-mini" disabled={off || !command.trim()}>
              {t("openwork.roadmap.add")}
            </button>
          </form>
        )}
      </fieldset>
    </div>
  );
}
