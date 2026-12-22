// The outside agents a person lets into a project (spark agent-leases): each by the name the person gave
// it, what it says it is, where it stands, the calls it may still run without asking, the notes it left,
// and Revoke, which ends it at once. Before the first answer the list reads "checking", and a read that
// failed says so: it is never shown as none. One layer down: its notes, and the connect form; the config
// a connect answers is drawn once in a code block with Copy, and is gone when the layer closes.

import { useCallback, useEffect, useMemo, useState } from "react";
import * as api from "../../../lib/api";
import { AGENT_CALLS_MAX, AGENT_FILE_MB_MAX, AGENT_LABEL_MAX, AGENTS_MAX, type AgentLease, type AgentNote, type App, type SpaceSummary } from "../../../lib/contract";
import { createMirror } from "../../../lib/mirror";
import { reasonOf, useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { back, drill } from "../../shell/state";
import type { PanelDef } from "../../shell/types";
import { ago } from "../load";
import { Refusal } from "../parts";
import { GROUP, GROUP_ORDER, LENGTHS, askingTools, bodyOf, emptyForm, problemOf, standingOf, usedLine, usedUp, whereOf, type ConnectForm, type Group } from "./agentWords";

/** How often the list is read with nothing else happening: a call without asking moves its count. */
export const POLL_MS = 15_000;
const REREAD_MIN_MS = 5_000;

type ReadState = "checking" | "ok" | "failed";

/**
 * A project's connected agents, read through one mirror (lib/mirror.ts): on mount, on a card filed or
 * answered in this project (an agent's ask, its signature card), now and again, and at once after an act.
 * An answer older than one shown is never applied.
 */
function useAgents(spaceId: string) {
  const [agents, setAgents] = useState<AgentLease[]>([]);
  const [read, setRead] = useState<ReadState>("checking");
  const [problem, setProblem] = useState("");
  const cards = useMain((s) => s.waiting.filter((c) => c.space_id === spaceId).length + s.resolved.filter((c) => c.space_id === spaceId).length);

  const mirror = useMemo(
    () =>
      createMirror<AgentLease[]>({
        read: () => api.listAgents(spaceId),
        apply: (list) => {
          setAgents(Array.isArray(list) ? list : []);
          setRead("ok");
          setProblem("");
        },
        onFail: (e) => {
          setProblem(reasonOf(e, t("places.agents.problem")));
          setRead((r) => (r === "ok" ? "ok" : "failed"));
        },
        now: () => Date.now(),
        rereadMinMs: REREAD_MIN_MS,
      }),
    [spaceId],
  );

  useEffect(() => {
    setAgents([]);
    setRead("checking");
    setProblem("");
    const stop = mirror.hold();
    const timer = setInterval(() => mirror.nudge(), POLL_MS);
    return () => {
      clearInterval(timer);
      stop();
      mirror.reset();
    };
  }, [mirror]);

  // a card filed or answered here may be an agent's
  useEffect(() => {
    mirror.nudge();
  }, [cards, mirror]);

  const put = useCallback(
    (lease: AgentLease) => {
      setAgents((list) => (list.some((a) => a.id === lease.id) ? list.map((a) => (a.id === lease.id ? lease : a)) : [...list, lease]));
      setRead("ok");
      void mirror.refresh();
    },
    [mirror],
  );

  const revoke = useCallback(
    async (leaseId: string) => {
      await api.revokeAgent(spaceId, leaseId);
      setAgents((list) => list.map((a) => (a.id === leaseId ? { ...a, state: "ended" } : a)));
      await mirror.refresh();
    },
    [mirror, spaceId],
  );

  const retry = useCallback(() => void mirror.refresh(), [mirror]);
  return { agents, read, problem, put, revoke, retry };
}

export function useAgentsPanel(project: SpaceSummary): PanelDef {
  const { agents, read, problem, put, revoke, retry } = useAgents(project.id);
  const live = agents.filter((a) => a.state !== "ended").length;
  const full = live >= AGENTS_MAX;
  const connect = () => drill(t("places.agents.connect"), <Connect spaceId={project.id} onConnected={put} />, "agents");

  return {
    id: "agents",
    title: t("places.agents"),
    sub: live ? t("places.agents.n", { n: live }) : undefined,
    span: 6,
    rows: 2,
    state: read === "checking" ? "loading" : read === "failed" ? "error" : agents.length ? (problem ? "partial" : "ready") : "empty",
    wait: t("places.agents.checking"),
    problem: problem || t("places.agents.problem"),
    partial: problem,
    retry,
    empty: t("places.agents.none"),
    body: (
      <div className="lm-pl-stack">
        {agents.length ? (
          <ul className="lm-pl-agents">
            {agents.map((a) => (
              <AgentRow key={a.id} lease={a} spaceId={project.id} revoke={() => revoke(a.id)} />
            ))}
          </ul>
        ) : null}
        <div className="lm-pl-actions">
          <button type="button" className="lm-btn" disabled={full} onClick={connect}>
            {t("places.agents.connect")}
          </button>
        </div>
        {full ? <p className="lm-pl-meta">{t("places.agents.full", { n: AGENTS_MAX })}</p> : null}
      </div>
    ),
    more: () => <p className="lm-lead">{t("places.agents.lead")}</p>,
  };
}

function AgentRow({ lease, spaceId, revoke }: { lease: AgentLease; spaceId: string; revoke: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const standing = standingOf(lease);
  const used = usedLine(lease);
  const go = async () => {
    setBusy(true);
    setRefusal("");
    try {
      await revoke();
    } catch (e) {
      setRefusal(reasonOf(e, t("places.agents.revoke.problem")));
    }
    setBusy(false);
  };
  return (
    <li className="lm-pl-agent" data-state={lease.state} data-used-up={usedUp(lease) ? "" : undefined} data-ref={lease.label}>
      <div>
        <b dir="auto">{lease.label}</b>
        <small>
          {lease.client ? `${t("places.agents.says", { client: lease.client })} · ` : ""}
          <span className="lm-pl-state" data-tone={standing.tone}>
            {standing.words}
          </span>
        </small>
        {used ? <small>{used}</small> : null}
      </div>
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" onClick={() => drill(lease.label, <Notes lease={lease} spaceId={spaceId} />, "agents")}>
          {t("places.agents.notes", { n: lease.notes })}
        </button>
        {lease.state !== "ended" ? (
          <button type="button" className="lm-btn" disabled={busy} aria-label={t("places.agents.revoke.label", { name: lease.label })} onClick={() => void go()}>
            {busy ? t("places.agents.ending") : t("places.agents.revoke")}
          </button>
        ) : null}
      </div>
      <Refusal text={refusal} />
    </li>
  );
}

/** The notes it left, read when opened; their text is shown as text, never as markup. */
function Notes({ lease, spaceId }: { lease: AgentLease; spaceId: string }) {
  const [notes, setNotes] = useState<AgentNote[] | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    api.listAgentNotes(spaceId).then(
      (all) => live && setNotes((all ?? []).filter((n) => n.label === lease.label)),
      (e: unknown) => live && setProblem(reasonOf(e, t("places.agents.notes.problem"))),
    );
    return () => {
      live = false;
    };
  }, [spaceId, lease.label]);
  if (problem) return <Refusal text={problem} />;
  if (notes === null)
    return (
      <p className="lm-wait" role="status">
        {t("panel.reading")}
      </p>
    );
  if (!notes.length) return <p>{t("places.agents.notes.none")}</p>;
  return (
    <ul className="lm-pl-list">
      {notes.map((n) => (
        <li key={n.id}>
          <span className="lm-pl-pre" dir="auto">{n.text}</span>
          <small>{ago(n.created)}</small>
        </li>
      ))}
    </ul>
  );
}

type Phase = { at: "form" } | { at: "minting" } | { at: "shown"; config: string };

/** Letting an outside agent use a project, in one short form, one layer down. */
function Connect({ spaceId, onConnected }: { spaceId: string; onConnected: (lease: AgentLease) => void }) {
  const [apps, setApps] = useState<App[] | null>(null);
  const [appsProblem, setAppsProblem] = useState("");
  const [phase, setPhase] = useState<Phase>({ at: "form" });
  const [form, setForm] = useState<ConnectForm>(emptyForm);
  const [refusal, setRefusal] = useState("");
  useEffect(() => {
    let live = true;
    api.spaceApps(spaceId).then(
      (list) => live && setApps(list ?? []),
      (e: unknown) => live && setAppsProblem(reasonOf(e, t("places.apps.problem"))),
    );
    return () => {
      live = false;
    };
  }, [spaceId]);

  const appsRead = apps !== null;
  const needsApps = form.unattended || (form.groups.apps && !GROUP_ORDER.every((g) => form.groups[g]));
  const wrong = problemOf(form) || (needsApps && !appsRead ? appsProblem || t("places.agents.p.apps") : "");
  const set = (patch: Partial<ConnectForm>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    if (wrong || phase.at !== "form") return;
    setRefusal("");
    setPhase({ at: "minting" });
    try {
      const answer = await api.connectAgent(spaceId, bodyOf(form, apps ?? []));
      onConnected(answer.lease);
      setPhase({ at: "shown", config: answer.config });
    } catch (e) {
      setRefusal(reasonOf(e, t("places.agents.connect.problem")));
      setPhase({ at: "form" });
    }
  };

  if (phase.at === "shown") return <Shown config={phase.config} />;
  const busy = phase.at === "minting";
  const asking = askingTools(apps ?? []);
  const setLength = (minutes: number) => {
    const free = Number(form.freeMinutes.trim());
    // the time without asking follows the length while it was the length, and never outlasts it
    const freeMinutes = !Number.isFinite(free) || free === form.minutes || free > minutes ? String(minutes) : form.freeMinutes;
    set({ minutes, freeMinutes });
  };
  const toggleGroup = (g: Group) => set({ groups: { ...form.groups, [g]: !form.groups[g] } });
  const toggleFree = (name: string) => set({ free: form.free.includes(name) ? form.free.filter((n) => n !== name) : [...form.free, name] });

  return (
    <form
      className="lm-pl-form"
      aria-label={t("places.agents.connect")}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p>{t("places.agents.connect.lead")}</p>
      <label className="lm-pl-field">
        <span className="lm-pl-label">{t("places.agents.f.name")}</span>
        <input className="lm-pl-input" maxLength={AGENT_LABEL_MAX} autoComplete="off" value={form.label} disabled={busy} onChange={(e) => set({ label: e.target.value })} />
        <small>{t("places.agents.f.name.help")}</small>
      </label>
      <fieldset className="lm-pl-fieldset" disabled={busy}>
        <legend className="lm-pl-label">{t("places.agents.f.length")}</legend>
        <div className="lm-pl-actions">
          {LENGTHS.map((m) => (
            <button key={m} type="button" className="lm-chip" aria-pressed={form.minutes === m} onClick={() => setLength(m)}>
              {t("places.agents.minutes", { n: m })}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="lm-pl-fieldset" disabled={busy}>
        <legend className="lm-pl-label">{t("places.agents.f.use")}</legend>
        {GROUP_ORDER.map((g) => (
          <label key={g} className="lm-pl-tick">
            <input type="checkbox" checked={form.groups[g]} onChange={() => toggleGroup(g)} />
            <span>
              <b>{t(GROUP[g].name)}</b>
              <small>{t(GROUP[g].hint)}</small>
            </span>
          </label>
        ))}
        <small>{t("places.agents.f.answers")}</small>
      </fieldset>
      <label className="lm-pl-tick">
        <input type="checkbox" checked={form.unattended} disabled={busy} onChange={() => set({ unattended: !form.unattended })} />
        <span>
          <b>{t("places.agents.f.unattended")}</b>
          <small>{t("places.agents.f.unattended.help")}</small>
        </span>
      </label>
      {form.unattended ? (
        <fieldset className="lm-pl-fieldset" disabled={busy}>
          <legend className="lm-pl-label">{t("places.agents.f.free")}</legend>
          {appsRead && !asking.length ? <small>{t("places.agents.f.free.none")}</small> : null}
          {asking.map((x) => (
            <label key={x.name} className="lm-pl-tick">
              <input type="checkbox" checked={form.free.includes(x.name)} onChange={() => toggleFree(x.name)} />
              <span>
                <b>{x.tool.name}</b>
                <small>
                  {whereOf(x)}
                  {x.tool.description ? ` · ${x.tool.description}` : ""}
                </small>
              </span>
            </label>
          ))}
          <div className="lm-pl-limits">
            <label className="lm-pl-field">
              <span className="lm-pl-label">{t("places.agents.f.calls")}</span>
              <input className="lm-pl-input" type="number" inputMode="numeric" min={1} max={AGENT_CALLS_MAX} value={form.calls} onChange={(e) => set({ calls: e.target.value })} />
            </label>
            <label className="lm-pl-field">
              <span className="lm-pl-label">{t("places.agents.f.freeMinutes")}</span>
              <input className="lm-pl-input" type="number" inputMode="numeric" min={1} max={form.minutes} value={form.freeMinutes} onChange={(e) => set({ freeMinutes: e.target.value })} />
            </label>
            <label className="lm-pl-field">
              <span className="lm-pl-label">{t("places.agents.f.mb")}</span>
              <input className="lm-pl-input" type="number" inputMode="numeric" min={1} max={AGENT_FILE_MB_MAX} value={form.fileMb} onChange={(e) => set({ fileMb: e.target.value })} />
            </label>
          </div>
          <small>{t("places.agents.f.mb.help")}</small>
        </fieldset>
      ) : null}
      {wrong && !busy ? <small className="lm-pl-meta">{wrong}</small> : null}
      <div className="lm-pl-actions">
        <button type="submit" className="lm-btn" data-primary="" disabled={busy || !!wrong}>
          {busy ? t("places.agents.connecting") : t("places.agents.connect.do")}
        </button>
        <button type="button" className="lm-btn" disabled={busy} onClick={() => back()}>
          {t("places.cancel")}
        </button>
      </div>
      <Refusal text={refusal} />
    </form>
  );
}

/** The config, once, with Copy. A refused copy is said, never a press that does nothing. */
function Shown({ config }: { config: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () => {
    const write = navigator.clipboard?.writeText(config) ?? Promise.reject(new Error("no clipboard"));
    void write.then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <div className="lm-pl-stack">
      <p>{t("places.agents.shown")}</p>
      <figure className="lm-pl-config">
        <figcaption>{t("places.agents.config")}</figcaption>
        <pre>
          <code>{config}</code>
        </pre>
      </figure>
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" onClick={copy}>
          {copied ? t("places.copied") : t("places.copy")}
        </button>
        <button type="button" className="lm-btn" data-primary="" onClick={() => back()}>
          {t("places.done")}
        </button>
      </div>
      {copied === false ? <Refusal text={t("places.copy.problem")} /> : null}
    </div>
  );
}
