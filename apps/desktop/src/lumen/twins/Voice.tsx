// A twin's voice (`#twin/<id>/voice`): how it sounds now (one message from the other side and its reply,
// written by the daemon and kept until the voice changes), the traits Athena read from the messages
// picked (each with the messages it came from), the style dials, and the samples per channel, which the
// person may pick again or read again from the line they were sent on.

import { useEffect, useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { ChannelKind, Sample, TwinDetail } from "../../lib/contract";
import { semicolon } from "../locale/format";
import { t } from "../locale/t";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { drill, type HeadSpec } from "../shell/state";
import type { PanelDef } from "../shell/types";
import { channelName, day } from "./format";
import { Chip, go, Problem, stateOf, TwinGate, useTwin } from "./parts";
import { change, loadPreview, useTwinsData } from "./store";

const READ_AGAIN: ChannelKind[] = ["gmail", "outlook", "slack"];

export function VoicePage({ id }: { id: string }) {
  const r = useTwin(id);
  if (!r.value) return <TwinGate id={id} r={r} spans={[5, 7, 5, 7]} />;
  return <Voice twin={r.value} />;
}

const lineOf = (s: Sample): ChannelKind => s.channel ?? "gmail";

function Voice({ twin }: { twin: TwinDetail }) {
  const preview = useTwinsData((s) => s.previews[twin.id]);
  useEffect(() => {
    if (twin.state !== "setting_up") void loadPreview(twin.id);
  }, [twin.id, twin.state]);
  const name = twin.name || t("twins.unnamed");
  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [t("twins.kicker"), name, t("twins.voice.kicker")],
      title: t("twins.voice.title"),
      tools: (
        <button type="button" className="lm-btn" onClick={() => go({ view: "twin", id: twin.id })}>
          {t("twins.back", { name })}
        </button>
      ),
    }),
    [name, twin.id],
  );
  useStageHead(head);
  usePrompts(null);
  const traits = twin.pieces.filter((p) => p.place === "voice");
  const byId = new Map(twin.samples.map((s) => [s.id, s]));
  const lines = [...new Set(twin.samples.map(lineOf))];
  const p = preview?.value ?? twin.preview ?? null;

  const panels: PanelDef[] = [
    {
      id: "sounds",
      title: t("twins.voice.sounds"),
      sub: t("twins.voice.sounds.sub"),
      span: 5,
      state: p ? "ready" : twin.state === "setting_up" ? "empty" : stateOf(preview),
      empty: t("twins.voice.sounds.notYet"),
      wait: t("twins.voice.sounds.writing"),
      problem: preview?.problem,
      retry: () => void loadPreview(twin.id),
      body: p ? (
        <div className="lm-tw-sounds">
          <p className="lm-tw-them" dir="auto">{p.inbound}</p>
          <p className="lm-tw-me" dir="auto">{p.text}</p>
          {p.changed.length ? <p className="lm-tw-note">{t("twins.voice.changed", { what: p.changed.join(semicolon()) })}</p> : null}
        </div>
      ) : null,
    },
    {
      id: "traits",
      title: t("twins.voice.traits"),
      sub: t("twins.voice.traits.sub"),
      span: 7,
      state: traits.length ? "ready" : "empty",
      empty: t("twins.voice.traits.none"),
      body: (
        <ul className="lm-tw-list">
          {traits.map((tr) => {
            const from = (tr.evidence ?? []).map((e) => byId.get(e)).filter((s): s is Sample => !!s);
            return (
              <li key={tr.id} className="lm-tw-item">
                <button
                  type="button"
                  className="lm-tw-item__main"
                  onClick={() =>
                    drill(
                      tr.label,
                      <ul className="lm-tw-list">
                        {from.map((s) => (
                          <SampleRow key={s.id} s={s} />
                        ))}
                      </ul>,
                      "traits",
                    )
                  }
                >
                  <b dir="auto">{tr.label}</b>
                  <small>{tr.detail ? `${tr.detail} · ` : ""}{t("twins.voice.from", { n: from.length })}</small>
                </button>
                <span className="lm-tw-item__end">
                  <Chip tone="quiet">{tr.origin === "you" ? t("twins.piece.yours") : t("twins.piece.kept")}</Chip>
                </span>
              </li>
            );
          })}
        </ul>
      ),
    },
    {
      id: "style",
      title: t("twins.voice.style"),
      span: 5,
      state: twin.dials.length ? "ready" : "empty",
      empty: t("twins.voice.style.none"),
      focusable: false,
      body: (
        <dl className="lm-fields">
          {twin.dials.map((d) => (
            <div key={d.id}>
              <dt>{d.label}</dt>
              <dd>{t("twins.dial.value", { v: d.value, low: d.low, high: d.high })}</dd>
            </div>
          ))}
        </dl>
      ),
    },
    {
      id: "samples",
      title: t("twins.voice.samples"),
      sub: t("twins.voice.samples.sub", { n: twin.samples.filter((s) => s.picked).length }),
      span: 7,
      state: twin.samples.length ? "ready" : "empty",
      empty: t("twins.voice.samples.none"),
      body: (
        <div className="lm-tw-doc">
          {lines.map((line) => (
            <section key={line} className="lm-tw-place" aria-label={channelName(line)}>
              <h4>
                {channelName(line)}
                <small>{t("twins.voice.picked", { n: twin.samples.filter((s) => lineOf(s) === line && s.picked).length, of: twin.samples.filter((s) => lineOf(s) === line).length })}</small>
              </h4>
              <ul className="lm-tw-list">
                {twin.samples
                  .filter((s) => lineOf(s) === line && s.picked)
                  .map((s) => (
                    <SampleRow key={s.id} s={s} />
                  ))}
              </ul>
            </section>
          ))}
        </div>
      ),
      more: () => <PickAgain twin={twin} />,
    },
  ];
  return <PanelGrid panels={panels} label={t("twins.panels")} />;
}

function SampleRow({ s }: { s: Sample }) {
  return (
    <li className="lm-tw-item" data-picked={s.picked ? "" : undefined}>
      <span className="lm-tw-item__main">
        <b dir="auto">{s.excerpt || s.subject}</b>
        <small>{t("twins.sample.meta", { to: s.to, date: day(s.date), words: s.words })}</small>
      </span>
    </li>
  );
}

/** The samples picked again (the voice is learned again from them), or a line read again. */
function PickAgain({ twin }: { twin: TwinDetail }) {
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const on = (s: Sample) => picks[s.id] ?? s.picked;
  const ids = twin.samples.filter(on).map((s) => s.id);
  const lines = [...new Set(twin.samples.map(lineOf))];
  const run = async (call: () => Promise<TwinDetail | undefined>) => {
    setBusy(true);
    setProblem(await change(call));
    setPicks({});
    setBusy(false);
  };
  return (
    <div className="lm-tw-form">
      <p className="lm-tw-note">{t("twins.voice.pick.how")}</p>
      {lines.map((line) => (
        <section key={line} className="lm-tw-sec" aria-label={channelName(line)}>
          <h4>{channelName(line)}</h4>
          {twin.samples
            .filter((s) => lineOf(s) === line)
            .map((s) => (
              <label key={s.id} className="lm-tw-tick" data-on={on(s) ? "" : undefined} data-off={s.why_not ? "" : undefined}>
                <input type="checkbox" checked={on(s)} disabled={!!s.why_not || busy} onChange={() => setPicks((p) => ({ ...p, [s.id]: !on(s) }))} />
                <span>
                  <b dir="auto">{s.excerpt || s.subject}</b>
                  <small>{t("twins.sample.meta", { to: s.to, date: day(s.date), words: s.words })}</small>
                  {s.why_not ? <small data-why="">{s.why_not}</small> : null}
                </span>
              </label>
            ))}
          {READ_AGAIN.includes(line) ? (
            <button type="button" className="lm-link" disabled={busy} onClick={() => void run(() => api.twinChannel(twin.id, line as "gmail" | "outlook" | "slack"))}>
              {t("twins.voice.readAgain", { name: channelName(line) })}
            </button>
          ) : null}
        </section>
      ))}
      <div className="lm-tw-acts">
        <button type="button" className="lm-btn" data-primary="" disabled={busy || !ids.length} onClick={() => void run(() => api.twinSamples(twin.id, ids))}>
          {busy ? t("twins.voice.learning") : t("twins.slip.samples.go", { n: ids.length })}
        </button>
      </div>
      <Problem text={problem} />
    </div>
  );
}
