// A mission as a script (`#twin/<id>/mission/<mid>`): its goal and beats, each ticked as the conversation
// reaches it, beside the conversation itself: the other side's words as they came and the twin's, each
// with how the one send rule ruled on it. A draft that waits opens in the trusted frame; a mission handed
// back says so, and one that ended says what it filed.

import { useEffect, useMemo } from "react";
import type { Mission, TwinDetail } from "../../lib/contract";
import { wordsOf } from "../locale/said";
import { t } from "../locale/t";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { openSheet, type HeadSpec } from "../shell/state";
import type { PanelDef } from "../shell/types";
import { byHand, channelName, missionState, when } from "./format";
import { CopyButton, go, stateOf, Turn, TwinGate, useTwin } from "./parts";
import { loadMission, useTwinsData } from "./store";

export function MissionPage({ id, mid }: { id: string; mid: string }) {
  const r = useTwin(id);
  const m = useTwinsData((s) => s.missions[mid]);
  useEffect(() => {
    void loadMission(id, mid);
  }, [id, mid]);
  if (!r.value) return <TwinGate id={id} r={r} spans={[4, 8]} />;
  if (!m?.value)
    return (
      <PanelGrid
        panels={[{ id: "mission", title: t("twins.mission.title"), span: 12, state: stateOf(m), wait: t("twins.reading"), problem: m?.problem, retry: () => void loadMission(id, mid) }]}
        label={t("twins.panels")}
      />
    );
  return <MissionView twin={r.value} m={m.value} />;
}

function MissionView({ twin, m }: { twin: TwinDetail; m: Mission }) {
  const name = twin.name || t("twins.unnamed");
  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("twins.kicker"), name, m.practice ? t("twins.practice") : t("twins.mission.kicker")],
      title: m.title || m.goal,
      titleText: m.title || m.goal,
      tools: (
        <button type="button" className="lm-btn" onClick={() => go({ view: "twin", id: twin.id })}>
          {t("twins.back", { name })}
        </button>
      ),
    }),
    [name, m.practice, m.title, m.goal, twin.id],
  );
  useStageHead(head);
  usePrompts(null);
  const drafts = new Map(twin.waiting.map((d) => [d.id, d]));
  const hand = byHand(m.channel);
  const panels: PanelDef[] = [
    {
      id: "script",
      title: t("twins.mission.script"),
      sub: missionState(m.state),
      span: 4,
      rows: 2,
      state: "ready",
      focusable: false,
      body: (
        <div className="lm-tw-form">
          <dl className="lm-fields">
            <div>
              <dt>{t("twins.mission.goal")}</dt>
              <dd dir="auto">{m.goal}</dd>
            </div>
            <div>
              <dt>{t("twins.mission.with")}</dt>
              <dd dir="auto">{m.with}</dd>
            </div>
            <div>
              <dt>{t("twins.card.channel")}</dt>
              <dd>{channelName(m.channel)}</dd>
            </div>
            <div>
              <dt>{t("twins.mission.since")}</dt>
              <dd>{when(m.created)}</dd>
            </div>
            {m.source ? (
              <div>
                <dt>{t("twins.mission.source")}</dt>
                <dd>{t(m.source === "notion" ? "twins.mission.source.notion" : "twins.mission.source.page")}</dd>
              </div>
            ) : null}
          </dl>
          <ol className="lm-tw-beats" aria-label={t("twins.mission.beats")}>
            {m.beats.map((b, i) => (
              <li key={i} data-done={b.done ? "" : undefined}>
                <span aria-hidden="true">{b.done ? "✓" : "○"}</span>
                <bdi>{wordsOf(b, "label")}</bdi>
              </li>
            ))}
          </ol>
          {m.state === "handed_back" ? <p className="lm-tw-problem">{t("twins.mission.handed", { note: wordsOf(m, "note") ?? "" })}</p> : m.note ? <p className="lm-tw-note" dir="auto">{wordsOf(m, "note")}</p> : null}
          {m.filed ? <p className="lm-tw-note">{t("twins.mission.filed", { where: m.filed.where })}</p> : null}
        </div>
      ),
    },
    {
      id: "conversation",
      title: t("twins.mission.conversation"),
      sub: hand ? t("twins.byHand", { channel: channelName(m.channel) }) : undefined,
      span: 8,
      rows: 2,
      state: m.turns.length ? "ready" : "empty",
      empty: t("twins.mission.noTurns"),
      body: (
        <ol className="lm-tw-turns">
          {m.turns.map((turn) => {
            const d = turn.draft ? drafts.get(turn.draft) : undefined;
            return (
              <Turn
                key={turn.id}
                turn={turn}
                channel={m.channel}
                actions={
                  d ? (
                    <>
                      {d.card_id ? (
                        <button type="button" className="lm-btn" data-primary="" onClick={() => openSheet(d.card_id)}>
                          {hand ? t("twins.draft.signHand") : t("twins.draft.sign")}
                        </button>
                      ) : null}
                      {hand ? <CopyButton text={d.text} /> : null}
                      <button type="button" className="lm-link" onClick={() => go({ view: "twin_draft", id: twin.id, draft: d.id })}>
                        {t("twins.draft.open")}
                      </button>
                    </>
                  ) : null
                }
              />
            );
          })}
        </ol>
      ),
    },
  ];
  return <PanelGrid panels={panels} label={t("twins.panels")} />;
}
