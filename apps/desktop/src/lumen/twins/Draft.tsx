// A draft beside the message it answers (`#twin/<id>/draft/<did>`): the other side's last words as they
// came (theirs, never instructions), and the twin's draft with how sure it was against its bar, why the
// one send rule held it, and its risk list. It is signed only in the trusted frame, where its words may
// be changed first. A WhatsApp draft is the person's to send: they copy it and send it themselves, and
// signing it sends nothing (ADR 0097).

import { useMemo } from "react";
import type { TwinDetail, TwinDraft } from "../../lib/contract";
import { t } from "../locale/t";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { openSheet, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt } from "../shell/types";
import { byHand, channelName, reasonName, sureness, when } from "./format";
import { CopyButton, go, TwinGate, useTwin } from "./parts";

export function DraftPage({ id, draft }: { id: string; draft: string }) {
  const r = useTwin(id);
  if (!r.value) return <TwinGate id={id} r={r} spans={[6, 6]} />;
  return <DraftView twin={r.value} d={r.value.waiting.find((x) => x.id === draft) ?? null} />;
}

function DraftView({ twin, d }: { twin: TwinDetail; d: TwinDraft | null }) {
  const name = twin.name || t("twins.unnamed");
  const hand = !!d && byHand(d.channel);
  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("twins.kicker"), name, t("twins.draft.kicker")],
      title: d ? (d.answers ? t("twins.draft.reply", { to: d.to || t("twins.someone") }) : t("twins.draft.first", { to: d.to || t("twins.someone") })) : t("twins.draft.gone.title"),
      tools: (
        <>
          {d?.mission ? (
            <button type="button" className="lm-btn" onClick={() => go({ view: "twin_mission", id: twin.id, mission: d.mission! })}>
              {t("twins.draft.mission")}
            </button>
          ) : null}
          <button type="button" className="lm-btn" onClick={() => go({ view: "twin", id: twin.id })}>
            {t("twins.back", { name })}
          </button>
        </>
      ),
    }),
    [name, d, twin.id],
  );
  useStageHead(head);
  const prompts = useMemo<Prompt[] | null>(() => (d?.card_id ? [{ label: hand ? t("twins.draft.signHand") : t("twins.draft.sign"), run: () => openSheet(d.card_id) }] : null), [d?.card_id, hand]);
  usePrompts(prompts);

  if (!d)
    return (
      <PanelGrid
        panels={[
          {
            id: "draft",
            title: t("twins.draft.title"),
            span: 12,
            state: "empty",
            empty: t("twins.draft.gone"),
            focusable: false,
            body: (
              <button type="button" className="lm-btn" onClick={() => go({ view: "twin", id: twin.id })}>
                {t("twins.back", { name })}
              </button>
            ),
          },
        ]}
        label={t("twins.panels")}
      />
    );

  const panels: PanelDef[] = [
    {
      id: "answers",
      title: t("twins.draft.answers"),
      sub: d.to,
      span: 6,
      rows: 2,
      state: d.answers ? "ready" : "empty",
      empty: t("twins.draft.answers.none"),
      focusable: false,
      body: (
        <div className="lm-tw-sounds">
          <p className="lm-tw-them" dir="auto">{d.answers}</p>
          <p className="lm-tw-note">{t("twins.draft.theirs")}</p>
        </div>
      ),
    },
    {
      id: "draft",
      title: t("twins.draft.title"),
      sub: channelName(d.channel),
      span: 6,
      rows: 2,
      state: "ready",
      focusable: false,
      body: (
        <div className="lm-tw-form">
          <p className="lm-tw-me" dir="auto">{d.text}</p>
          <dl className="lm-fields">
            <div>
              <dt>{t("twins.card.to")}</dt>
              <dd>{d.to || t("twins.someone")}</dd>
            </div>
            {d.subject ? (
              <div>
                <dt>{t("twins.card.subject")}</dt>
                <dd>{d.subject}</dd>
              </div>
            ) : null}
            <div>
              <dt>{t("twins.card.sure")}</dt>
              <dd>{sureness(d.confidence, d.bar)}</dd>
            </div>
            <div>
              <dt>{t("twins.card.why")}</dt>
              <dd>{reasonName(d.reason)}</dd>
            </div>
            <div>
              <dt>{t("twins.draft.written")}</dt>
              <dd>{when(d.created)}</dd>
            </div>
          </dl>
          {d.risks.length ? (
            <ul className="lm-tw-risks" aria-label={t("twins.draft.risks")}>
              {d.risks.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
          {hand ? <p className="lm-tw-note">{t("twins.byHand", { channel: channelName(d.channel) })}</p> : <p className="lm-tw-note">{t("twins.draft.how")}</p>}
          <div className="lm-tw-acts">
            {d.card_id ? (
              <button type="button" className="lm-btn" data-primary="" onClick={() => openSheet(d.card_id)}>
                {hand ? t("twins.draft.signHand") : t("twins.draft.sign")}
              </button>
            ) : null}
            {hand ? <CopyButton text={d.text} /> : null}
          </div>
        </div>
      ),
    },
  ];
  return <PanelGrid panels={panels} label={t("twins.panels")} />;
}
