// Giving a twin a mission (`#twin/<id>/entry`): the line it works on (each with what the one send rule
// lets it do there), the conversation (a recent one, or someone new by address; WhatsApp only a chat the
// person dropped in), and the goal (her suggestions in pencil, or the person's own words). It starts on
// `POST /twins/{id}/missions` and opens the mission.

import { useEffect, useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { ChannelKind, ConnectorKind, ThreadSummary, TwinChannel, TwinDetail } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { useAskHandler, usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import type { HeadSpec } from "../shell/state";
import type { PanelDef, PanelState } from "../shell/types";
import { byHand, channelLevel, channelName, levelSays, when } from "./format";
import { go, Problem, TwinGate, useTwin } from "./parts";
import { loadMission } from "./store";

type Line = Exclude<ConnectorKind, "notion">;
const LINES: Line[] = ["gmail", "outlook", "slack", "whatsapp"];
const isLine = (k: ChannelKind): k is Line => (LINES as ChannelKind[]).includes(k);

export function EntryPage({ id }: { id: string }) {
  const r = useTwin(id);
  if (!r.value) return <TwinGate id={id} r={r} spans={[3, 5, 4]} />;
  return <Entry twin={r.value} />;
}

type Pick = { thread: string; with: string } | { to: string };

function Entry({ twin }: { twin: TwinDetail }) {
  const lines = twin.channels.filter((c): c is TwinChannel & { kind: Line } => isLine(c.kind));
  const [line, setLine] = useState<Line | null>(lines[0]?.kind ?? null);
  const [threads, setThreads] = useState<{ list: ThreadSummary[]; state: PanelState; problem: string }>({ list: [], state: "loading", problem: "" });
  const [pick, setPick] = useState<Pick | null>(null);
  const [to, setTo] = useState("");
  const [goals, setGoals] = useState<{ list: string[]; state: "idle" | "loading" | "ready" | "error" }>({ list: [], state: "idle" });
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const name = twin.name || t("twins.unnamed");
  const channel = lines.find((c) => c.kind === line) ?? null;

  const readThreads = (l: Line) => {
    setThreads({ list: [], state: "loading", problem: "" });
    api.twinThreads(twin.id, l).then(
      (list) => setThreads({ list: list ?? [], state: list?.length ? "ready" : "empty", problem: "" }),
      (e) => setThreads({ list: [], state: "error", problem: reasonOf(e, t("twins.problem.unreachable")) }),
    );
  };
  useEffect(() => {
    setPick(null);
    setGoals({ list: [], state: "idle" });
    if (line) readThreads(line);
    // the line picked is what is read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, twin.id]);

  const choose = (p: Pick) => {
    setPick(p);
    setGoals({ list: [], state: "loading" });
    const body = "thread" in p ? { thread: p.thread } : { to: p.to };
    api.twinGoals(twin.id, line && line !== "gmail" ? { ...body, channel: line } : body).then(
      (list) => setGoals({ list: list ?? [], state: "ready" }),
      () => setGoals({ list: [], state: "error" }),
    );
  };

  const start = async (words = goal) => {
    if (!pick || !words.trim() || !line) return;
    setBusy(true);
    setProblem("");
    try {
      const m = await api.startMission(twin.id, { thread: "thread" in pick ? pick.thread : pick.to, goal: words.trim(), ...(line !== "gmail" ? { channel: line } : {}) });
      if (m?.id) {
        await loadMission(twin.id, m.id);
        go({ view: "twin_mission", id: twin.id, mission: m.id });
      }
    } catch (e) {
      setProblem(reasonOf(e, t("twins.problem.unreachable")));
    } finally {
      setBusy(false);
    }
  };
  useAskHandler((q) => {
    setGoal(q);
    void start(q);
    return true;
  });
  // Her goals, one click each.
  const goalPrompts = useMemo(() => goals.list.map((g) => ({ label: g, run: () => setGoal(g) })), [goals.list]);
  usePrompts(goalPrompts.length ? goalPrompts : null);

  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("twins.kicker"), name, t("twins.entry.kicker")],
      title: t("twins.entry.title"),
      tools: (
        <button type="button" className="lm-btn" onClick={() => go({ view: "twin", id: twin.id })}>
          {t("twins.back", { name })}
        </button>
      ),
    }),
    [name, twin.id],
  );
  useStageHead(head);

  const live = twin.state === "live";
  const panels: PanelDef[] = [
    {
      id: "line",
      title: t("twins.entry.line"),
      span: 3,
      rows: 2,
      state: lines.length ? "ready" : "empty",
      empty: t("twins.entry.noLine"),
      focusable: false,
      body: (
        <div className="lm-tw-form">
          <div className="lm-tw-pick" role="radiogroup" aria-label={t("twins.entry.line")}>
            {lines.map((c) => (
              <button key={c.kind} type="button" role="radio" aria-checked={line === c.kind} className="lm-tw-item__main" data-on={line === c.kind ? "" : undefined} onClick={() => setLine(c.kind)}>
                <b>{channelName(c.kind)}</b>
                <small>{channelLevel(c)}</small>
              </button>
            ))}
          </div>
          {channel ? <p className="lm-tw-note">{byHand(channel.kind) ? t("twins.level.byHand") : levelSays(channel.autonomy, channel.bar)}</p> : null}
          {!live ? <p className="lm-tw-note">{t("twins.entry.notLive")}</p> : null}
        </div>
      ),
    },
    {
      id: "with",
      title: t("twins.entry.with"),
      sub: line ? channelName(line) : undefined,
      span: 5,
      rows: 2,
      state: !line ? "empty" : threads.state === "empty" && line === "whatsapp" ? "empty" : threads.state === "empty" ? "ready" : threads.state,
      empty: line === "whatsapp" ? t("twins.entry.noChat") : t("twins.entry.noLine"),
      problem: threads.problem,
      retry: line ? () => readThreads(line) : undefined,
      focusable: false,
      body: (
        <div className="lm-tw-form">
          <ul className="lm-tw-list" role="listbox" aria-label={t("twins.entry.with")}>
            {threads.list.map((th) => (
              <li key={th.id} className="lm-tw-item">
                <button
                  type="button"
                  role="option"
                  aria-selected={!!pick && "thread" in pick && pick.thread === th.id}
                  className="lm-tw-item__main"
                  data-on={pick && "thread" in pick && pick.thread === th.id ? "" : undefined}
                  onClick={() => choose({ thread: th.id, with: th.with })}
                >
                  <b>{th.subject ? t("twins.thread.as", { with: th.with, subject: th.subject }) : th.with}</b>
                  <small>
                    <bdi>{th.snippet}</bdi> · {when(th.last_at)}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          {line && line !== "whatsapp" ? (
            <form
              className="lm-tw-acts"
              onSubmit={(e) => {
                e.preventDefault();
                if (to.trim()) choose({ to: to.trim() });
              }}
            >
              <label className="lm-tw-grow">
                <span>{t("twins.entry.new")}</span>
                <input className="lm-tw-input" value={to} placeholder={t("twins.entry.new.placeholder")} onChange={(e) => setTo(e.target.value)} />
              </label>
              <button type="submit" className="lm-btn" disabled={!to.trim()}>
                {t("twins.entry.new.go")}
              </button>
            </form>
          ) : null}
        </div>
      ),
    },
    {
      id: "goal",
      title: t("twins.entry.goal"),
      sub: pick ? ("thread" in pick ? pick.with : pick.to) : undefined,
      span: 4,
      rows: 2,
      state: pick ? "ready" : "empty",
      empty: t("twins.entry.pickFirst"),
      focusable: false,
      body: pick ? (
        <form
          className="lm-tw-form"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          {goals.state === "loading" ? (
            <p className="lm-wait" role="status">
              {t("twins.entry.goals.reading")}
            </p>
          ) : goals.list.length ? (
            <div className="lm-tw-pick" role="group" aria-label={t("twins.entry.goals")}>
              {goals.list.map((g) => (
                <button key={g} type="button" className="lm-tw-item__main" data-pencil="" data-on={goal === g ? "" : undefined} onClick={() => setGoal(g)}>
                  <b>{g}</b>
                </button>
              ))}
            </div>
          ) : (
            <p className="lm-tw-note">{goals.state === "error" ? t("twins.entry.goals.none") : t("twins.entry.goals.empty")}</p>
          )}
          <label>
            <span>{t("twins.entry.goal.own")}</span>
            <textarea className="lm-tw-input" rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} />
          </label>
          <div className="lm-tw-acts">
            <button type="submit" className="lm-btn" data-primary="" disabled={busy || !goal.trim() || !live}>
              {busy ? t("twins.entry.starting") : t("twins.entry.start")}
            </button>
          </div>
          <p className="lm-tw-note">{t("twins.entry.rule")}</p>
          <Problem text={problem} />
        </form>
      ) : null,
    },
  ];
  return <PanelGrid panels={panels} label={t("twins.panels")} />;
}
