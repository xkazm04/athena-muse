// The twins overview (`#twins`): this week's figures over every twin, the twins themselves (each with its
// channels and what waits), the drafts waiting for the person's signature, and the ledger of missions.
// Every figure is the daemon's; one it has not measured says so.

import { useEffect, useMemo } from "react";
import type { Mission, TwinDraft, TwinSummary } from "../../lib/contract";
import { wordsOf } from "../locale/said";
import { t } from "../locale/t";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { CutText } from "../shell/parts";
import { openSheet, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt } from "../shell/types";
import { channelLevel, channelName, measured, missionState, reasonName, stateName, sureness, usd, when } from "./format";
import { Chip, go, stateOf } from "./parts";
import { loadPage, useTwinsData } from "./store";

export function Overview() {
  const page = useTwinsData((s) => s.page);
  useEffect(() => {
    void loadPage();
  }, []);
  const twins = page.value?.twins ?? [];
  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("twins.kicker")],
      title: twins.length ? t("twins.overview.title", { n: twins.length }) : t("twins.overview.title.none"),
      tools: (
        <button type="button" className="lm-btn" onClick={() => go({ view: "twin", id: null })}>
          {t("twins.new")}
        </button>
      ),
    }),
    [twins.length],
  );
  useStageHead(head);
  const prompts = useMemo<Prompt[]>(() => [{ label: t("twins.new"), run: () => go({ view: "twin", id: null }) }], []);
  usePrompts(prompts);

  const retry = () => void loadPage();
  const base = stateOf(page);
  const drafts = twins.flatMap((tw) => tw.waiting.map((d) => ({ d, tw })));
  const missions = twins
    .flatMap((tw) => tw.missions.map((m) => ({ m, tw })))
    .sort((a, b) => (b.m.last_at ?? b.m.created).localeCompare(a.m.last_at ?? a.m.created));
  const stats = page.value?.stats;

  const panels: PanelDef[] = [
    {
      id: "week",
      title: t("twins.week.title"),
      sub: t("twins.week.sub"),
      span: 12,
      state: base,
      problem: page.problem,
      retry,
      focusable: false,
      body: stats ? (
        <dl className="lm-tw-stats">
          <Stat label={t("twins.stat.live")} value={measured(stats.live)} />
          <Stat label={t("twins.stat.waiting")} value={measured(stats.waiting_for_you)} warn={stats.waiting_for_you > 0} />
          <Stat label={t("twins.stat.open")} value={measured(stats.missions_open)} />
          <Stat label={t("twins.stat.sent")} value={measured(stats.sent_week)} />
          <Stat label={t("twins.stat.alone")} value={measured(stats.sent_alone_week)} />
          <Stat label={t("twins.stat.held")} value={measured(stats.held_by_risk_week)} />
          <Stat label={t("twins.stat.cost")} value={stats.cost_usd_week === undefined ? t("twins.unmeasured") : t("twins.est", { v: usd(stats.cost_usd_week) })} />
        </dl>
      ) : null,
    },
    {
      id: "wallet",
      title: t("twins.wallet.title"),
      sub: t("twins.wallet.sub"),
      span: 8,
      rows: 2,
      state: base === "ready" && !twins.length ? "empty" : base,
      problem: page.problem,
      retry,
      empty: t("twins.wallet.empty"),
      focusable: false,
      body:
        base === "ready" && !twins.length ? (
          <button type="button" className="lm-btn" onClick={() => go({ view: "twin", id: null })}>
            {t("twins.new")}
          </button>
        ) : (
          <div className="lm-tw-wallet">
            {twins.map((tw) => (
              <TwinCard key={tw.id} tw={tw} />
            ))}
          </div>
        ),
    },
    {
      id: "queue",
      title: t("twins.queue.title"),
      sub: t("twins.queue.sub"),
      span: 4,
      rows: 2,
      state: base === "ready" && !drafts.length ? "empty" : base,
      problem: page.problem,
      retry,
      empty: t("twins.queue.empty"),
      body: <Queue drafts={drafts} />,
      more: () => <Queue drafts={drafts} />,
    },
    {
      id: "ledger",
      title: t("twins.ledger.title"),
      sub: t("twins.ledger.sub"),
      span: 12,
      rows: 2,
      state: base === "ready" && !missions.length ? "empty" : base,
      problem: page.problem,
      retry,
      empty: t("twins.ledger.empty"),
      body: <Ledger rows={missions} />,
      more: () => <Ledger rows={missions} />,
    },
  ];
  return <PanelGrid panels={panels} label={t("twins.panels")} />;
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="lm-tw-stat" data-warn={warn ? "" : undefined} data-none={value === t("twins.unmeasured") ? "" : undefined}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function TwinCard({ tw }: { tw: TwinSummary }) {
  const tone = tw.state === "live" ? "good" : tw.state === "paused" ? "warn" : "quiet";
  return (
    <button type="button" className="lm-tw-card" onClick={() => go({ view: "twin", id: tw.id })}>
      <span className="lm-tw-card__h">
        <b>{tw.name || t("twins.unnamed")}</b>
        <Chip tone={tone}>{tw.state === "setting_up" ? t("twins.readiness", { n: tw.readiness }) : stateName(tw.state)}</Chip>
      </span>
      {tw.purpose ? <CutText className="lm-tw-card__p" dir="auto" text={tw.purpose} /> : null}
      <span className="lm-tw-card__ch">
        {tw.channels.map((c) => (
          <Chip key={c.kind} tone={c.status === "connected" ? undefined : "warn"}>
            {t("twins.channel.at", { name: channelName(c.kind), level: channelLevel(c) })}
          </Chip>
        ))}
      </span>
      <span className="lm-tw-card__f">
        <span>{t("twins.card.waiting", { n: tw.waiting_count })}</span>
        <span>{t("twins.card.open", { n: tw.open_missions })}</span>
        {tw.paused_because ? <span dir="auto">{tw.paused_because}</span> : null}
      </span>
    </button>
  );
}

function Queue({ drafts }: { drafts: { d: TwinDraft; tw: TwinSummary }[] }) {
  return (
    <ul className="lm-tw-list">
      {drafts.map(({ d, tw }) => (
        <li key={d.id} className="lm-tw-item">
          <button type="button" className="lm-tw-item__main" onClick={() => go({ view: "twin_draft", id: tw.id, draft: d.id })}>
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
  );
}

function Ledger({ rows }: { rows: { m: Mission; tw: TwinSummary }[] }) {
  return (
    <ul className="lm-tw-list" data-ledger="">
      {rows.map(({ m, tw }) => (
        <li key={m.id} className="lm-tw-item">
          <button type="button" className="lm-tw-item__main" onClick={() => go({ view: "twin_mission", id: tw.id, mission: m.id })}>
            <b dir="auto">{m.title || m.goal}</b>
            <small>
              <bdi>{tw.name || t("twins.unnamed")}</bdi> · <bdi>{m.with}</bdi> · {channelName(m.channel)}
              {m.practice ? ` · ${t("twins.practice")}` : ""}
            </small>
            {m.note ? <small dir="auto">{wordsOf(m, "note")}</small> : null}
          </button>
          <span className="lm-tw-item__end">
            <Chip tone={m.state === "resolved" ? "good" : m.state === "handed_back" ? "warn" : undefined}>{missionState(m.state)}</Chip>
            <small>{when(m.last_at ?? m.created)}</small>
          </span>
        </li>
      ))}
    </ul>
  );
}
