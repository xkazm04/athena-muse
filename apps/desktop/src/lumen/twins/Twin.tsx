// A project's twin (`#projects/<id>/twin`). While it is set up, its setup (Setup.tsx). Once issued: its channels with
// their levels and rules (and the lines it may be given), the drafts waiting for the person's signature,
// its week in figures, and its missions; the head gives it a mission, opens its voice, pauses it or lets
// it go live again.

import { useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { TwinDetail } from "../../lib/contract";
import { wordsOf } from "../locale/said";
import { t } from "../locale/t";
import { useLumen, usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { openSheet, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt } from "../shell/types";
import { ChannelRows } from "./Channels";
import { channelName, measured, missionState, reasonName, stateName, sureness, usd, when } from "./format";
import { Chip, go, nameIn, Problem, ToProject } from "./parts";
import { SetupView } from "./Setup";
import { change } from "./store";

export function TwinPage({ twin }: { twin: TwinDetail }) {
  return twin.state === "setting_up" ? <SetupView twin={twin} /> : <LiveView twin={twin} />;
}

/** Pausing it, and letting it go live again. */
export function useToggle(twin: TwinDetail | null) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (!twin) return;
    setBusy(true);
    setProblem(await change(() => (twin.state === "paused" ? api.twinGoLive(twin.id) : api.twinPause(twin.id))));
    setBusy(false);
  };
  return { problem, busy, toggle: () => void toggle() };
}

/** Why it is paused, in the reader's words. */
export const pausedLine = (twin: TwinDetail) => t("twins.paused.because", { why: wordsOf(twin, "paused_because") ?? stateName("paused") });

function LiveView({ twin }: { twin: TwinDetail }) {
  const { project } = useLumen();
  const { problem, busy, toggle } = useToggle(twin);
  const name = nameIn(project, twin);
  const paused = twin.state === "paused";
  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [project?.name ?? "", name, paused ? pausedLine(twin) : stateName(twin.state)],
      title: twin.purpose || name,
      titleText: twin.purpose || name,
      tools: (
        <>
          <button type="button" className="lm-btn" onClick={() => go({ view: "twin_entry", space: twin.space_id })}>
            {t("twins.entry.go")}
          </button>
          <button type="button" className="lm-btn" onClick={() => go({ view: "twin_voice", space: twin.space_id })}>
            {t("twins.voice.go")}
          </button>
          <button type="button" className="lm-btn" disabled={busy} onClick={toggle}>
            {paused ? t("twins.resume") : t("twins.pause")}
          </button>
          {project ? <ToProject project={project} /> : null}
        </>
      ),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, name, paused, twin.paused_because, twin.purpose, twin.state, twin.id, busy],
  );
  useStageHead(head);
  const prompts = useMemo<Prompt[]>(
    () => [
      { label: t("twins.entry.go"), run: () => go({ view: "twin_entry", space: twin.space_id }) },
      { label: t("twins.voice.go"), run: () => go({ view: "twin_voice", space: twin.space_id }) },
    ],
    [twin.space_id],
  );
  usePrompts(prompts);

  const missions = [...twin.missions].sort((a, b) => (b.last_at ?? b.created).localeCompare(a.last_at ?? a.created));
  const week = twin.week;
  const panels: PanelDef[] = [
    {
      id: "channels",
      title: t("twins.channels.title"),
      sub: t("twins.channels.sub"),
      span: 5,
      rows: 2,
      state: "ready",
      body: (
        <>
          <ChannelRows twin={twin} panel="channels" adds />
          <Problem text={problem} />
        </>
      ),
    },
    {
      id: "waiting",
      title: t("twins.queue.title"),
      sub: t("twins.queue.sub"),
      span: 4,
      state: twin.waiting.length ? "ready" : "empty",
      empty: t("twins.queue.empty"),
      body: (
        <ul className="lm-tw-list">
          {twin.waiting.map((d) => (
            <li key={d.id} className="lm-tw-item">
              <button type="button" className="lm-tw-item__main" onClick={() => go({ view: "twin_draft", space: twin.space_id, draft: d.id })}>
                <b>{t("twins.draft.to", { to: d.to || t("twins.someone") })}</b>
                <small>
                  {channelName(d.channel)} · {reasonName(d.reason)} · {sureness(d.confidence, d.bar)}
                </small>
              </button>
              {d.card_id ? (
                <button type="button" className="lm-link" onClick={() => openSheet(d.card_id)}>
                  {t("twins.sign")}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: "week",
      title: t("twins.week.title"),
      span: 3,
      state: "ready",
      focusable: false,
      body: (
        <dl className="lm-tw-stats">
          <div className="lm-tw-stat">
            <dt>{t("twins.stat.sent")}</dt>
            <dd>{measured(week.sent)}</dd>
          </div>
          <div className="lm-tw-stat">
            <dt>{t("twins.stat.alone")}</dt>
            <dd>{measured(week.sent_alone)}</dd>
          </div>
          <div className="lm-tw-stat">
            <dt>{t("twins.stat.held")}</dt>
            <dd>{measured(week.held_by_risk)}</dd>
          </div>
          <div className="lm-tw-stat">
            <dt>{t("twins.stat.reply")}</dt>
            <dd>{week.median_reply_min === undefined ? t("twins.unmeasured") : t("twins.minutes", { n: week.median_reply_min })}</dd>
          </div>
          <div className="lm-tw-stat">
            <dt>{t("twins.stat.cost")}</dt>
            <dd>{week.cost_usd === undefined ? t("twins.unmeasured") : t("twins.est", { v: usd(week.cost_usd) })}</dd>
          </div>
        </dl>
      ),
    },
    {
      id: "missions",
      title: t("twins.missions.title"),
      sub: twin.inbox ? t("twins.inbox.sub", { title: twin.inbox.title, n: twin.inbox.taken }) : t("twins.missions.sub"),
      span: 7,
      state: missions.length ? "ready" : "empty",
      empty: t("twins.missions.empty"),
      body: missions.length ? (
        <ul className="lm-tw-list">
          {missions.map((m) => (
            <li key={m.id} className="lm-tw-item">
              <button type="button" className="lm-tw-item__main" onClick={() => go({ view: "twin_mission", space: twin.space_id, mission: m.id })}>
                <b dir="auto">{m.title || m.goal}</b>
                <small>
                  <bdi>{m.with}</bdi> · {channelName(m.channel)}
                  {m.note ? <> · <bdi>{wordsOf(m, "note")}</bdi></> : null}
                </small>
              </button>
              <span className="lm-tw-item__end">
                <Chip tone={m.state === "resolved" ? "good" : m.state === "handed_back" ? "warn" : undefined}>{missionState(m.state)}</Chip>
                <small>{when(m.last_at ?? m.created)}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" className="lm-btn" onClick={() => go({ view: "twin_entry", space: twin.space_id })}>
          {t("twins.entry.go")}
        </button>
      ),
    },
  ];
  return <PanelGrid panels={panels} label={t("twins.twin")} />;
}
