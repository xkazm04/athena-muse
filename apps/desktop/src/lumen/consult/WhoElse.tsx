// Settings, Engine: who else she may ask (ADR NEXT-co). Each maker as it stands on this computer, the one command
// that installs or signs in its program, and a switch: turned on it is the person's yes, kept with its day.
// Nothing is on by itself, and nothing here asks a model anything.

import { useEffect } from "react";
import * as api from "../../lib/api";
import type { ConsultMaker, ConsultMakerBody, UsageSetting } from "../../lib/contract";
import { stampOf } from "../locale/format";
import { said } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { Amount, useLabSettings } from "../settings/lab";
import { CopyButton, Field, Refused, Section, Switch } from "../settings/parts";
import { createRead, useWrites } from "../settings/reads";
import { Told } from "./Told";
import { makerName, wayWords } from "./words";
import "./consult.css";

export const useMakers = createRead(() => api.consultMakers({ whole: true }));

const EFFORT: Record<string, MessageKey> = {
  low: "consult.effort.low",
  medium: "consult.effort.medium",
  high: "consult.effort.high",
  xhigh: "consult.effort.xhigh",
  max: "consult.effort.max",
};
const effortWords = (e: string) => (EFFORT[e] ? t(EFFORT[e]!) : e);

export function WhoElse() {
  const read = useMakers();
  const params = useLabSettings();
  const writes = useWrites();
  const { load } = read;
  const loadParams = params.load;
  useEffect(() => {
    void load();
    void loadParams();
  }, [load, loadParams]);
  const makers = read.value;
  const put = (m: ConsultMaker, body: ConsultMakerBody) => void writes.run(m.maker, async () => useMakers.getState().put(await api.setConsultMaker(m.maker, body)));
  const number = (key: string, label: string) => {
    const s = (params.value ?? []).find((x) => x.key === key);
    const set = (value: UsageSetting["value"]) => writes.run(key, async () => (useLabSettings.getState().put(await api.setUsageSetting(key, value ?? null)), true));
    return s ? (
      <>
        <Amount label={label} setting={s} busy={writes.busy === key} onSet={set} />
        <Refused reason={writes.refused[key]} what={label} />
      </>
    ) : null;
  };
  return (
    <Section title={t("consult.set.title")} hint={t("consult.set.hint")}>
      {makers?.off_code ? <p className="lm-st-warn">{said("", makers.off_code)}</p> : null}
      {makers ? (
        <ul className="lm-st-list">
          {makers.makers.map((m) => (
            <Maker key={m.maker} m={m} off={!!makers.off_code} busy={writes.busy === m.maker} refused={writes.refused[m.maker]} onPut={(body) => put(m, body)} />
          ))}
        </ul>
      ) : read.problem ? (
        <Refused reason={read.problem} />
      ) : (
        <p>{t("consult.set.read")}</p>
      )}
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" disabled={writes.busy === "again"} onClick={() => void writes.run("again", async () => useMakers.getState().put(await api.consultMakers({ again: true })))}>
          {t(writes.busy === "again" ? "consult.set.checking" : "consult.set.check")}
        </button>
        <small className="lm-st-hint">{t("consult.set.checkHint")}</small>
      </div>
      <Refused reason={writes.refused.again} what={t("consult.set.check")} />
      {number("consult_seats", t("consult.set.seats"))}
      {number("consult_wait_s", t("consult.set.wait"))}
    </Section>
  );
}

function Maker({ m, off, busy, refused, onPut }: { m: ConsultMaker; off: boolean; busy: boolean; refused?: string; onPut: (body: ConsultMakerBody) => void }) {
  const simulated = m.ready && !m.models;
  return (
    <li className="lm-st-item">
      <span className="lm-st-item__words">
        <b>
          {makerName(m.maker)}
          <span className="lm-st-state" data-s={simulated ? undefined : m.ready ? "good" : "warn"}>
            {t(simulated ? "consult.set.simulated" : m.ready ? "consult.set.ready" : "consult.set.notReady")}
          </span>
        </b>
        <small>{wayWords(m.engine)}</small>
        {m.why_code ?? m.note_code ? (
          <small>
            <Told text={said("", (m.why_code ?? m.note_code)!)} />
          </small>
        ) : null}
        {m.since ? <small>{t("consult.set.since", { day: stampOf(m.since, { dateStyle: "medium" }) })}</small> : null}
        {m.taken ? <small>{t("consult.set.taken", { n: m.taken })}</small> : null}
      </span>
      <span className="lm-st-item__acts">
        <Switch on={m.on} label={t("consult.ask", { names: makerName(m.maker) })} onChange={(on) => onPut({ on })} busy={busy || ((off || !m.ready) && !m.on)} />
      </span>
      {m.command && !m.ready ? (
        <div className="lm-st-item__more">
          <p className="lm-cs-command">
            <bdi className="lm-st-mono">{m.command}</bdi>
            <CopyButton text={m.command} label={t("consult.copy")} />
          </p>
        </div>
      ) : null}
      {m.on && m.models?.length ? (
        <div className="lm-st-item__more lm-cs-how">
          <Field label={t("consult.set.model")}>
            {(p) => (
              <select {...p} className="lm-st-input" value={m.model} disabled={busy} onChange={(e) => onPut({ model: e.target.value })}>
                {[...new Set([m.model, ...m.models!])].map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {m.efforts?.length ? (
            <Field label={t("consult.set.effort")}>
              {(p) => (
                <select {...p} className="lm-st-input" value={m.effort ?? ""} disabled={busy} onChange={(e) => onPut({ effort: e.target.value })}>
                  {m.efforts!.map((e) => (
                    <option key={e} value={e}>
                      {effortWords(e)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : null}
        </div>
      ) : null}
      {refused ? (
        <div className="lm-st-item__more">
          <Refused reason={refused} what={makerName(m.maker)} />
        </div>
      ) : null}
    </li>
  );
}
