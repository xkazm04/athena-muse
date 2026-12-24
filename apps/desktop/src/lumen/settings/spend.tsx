// Settings · The monthly cap: one limit over every project this month (UTC), on the engines billed to the
// person's own keys (ADR 0083). The spend is at list prices and an estimate, and says so; a plan or a model
// on this computer is not metered here, each with the daemon's reason. A project's own limits stay with the
// project (ADR 0043).

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import { comma } from "../locale/format";
import { t, wordsDir } from "../locale/t";
import { CAPS, CAP_SUGGESTED } from "../setup/engine";
import { engineName } from "./engine";
import { Field, Glance, Meter, Options, Refused, Section, usd, type Choice } from "./parts";
import { createRead, panelState, useWrites } from "./reads";
import type { ItemDef, Standing } from "./types";

export const useSpend = createRead(() => api.globalSpend());

/** The share of a cap from which it reads as near: the person's own setting for budgets (percent). */
const useNearPct = createRead(async () => (await api.usageSettings()).find((s) => s.key === "notify_budget_pct")?.value as number | undefined);

function useNear(spent: number, cap: number | undefined): boolean {
  const pct = useNearPct((r) => r.value);
  // read again each time it is shown: the share is changed elsewhere
  useEffect(() => void useNearPct.getState().load(), []);
  return cap !== undefined && cap > 0 && pct != null && spent * 100 >= cap * pct;
}

const NONE = "none";
const OWN = "own";

export function useSpendItem(): ItemDef {
  const r = useSpend();
  useEffect(() => {
    if (r.state === "idle") void useSpend.getState().load();
  }, [r.state]);
  const s = r.value;
  const cap = s?.month_usd;
  const spent = s ? s.spent_usd + s.held_usd : 0;
  const near = useNear(spent, cap);
  const standing: Standing | undefined = !s ? undefined : cap === undefined ? "todo" : near ? "missing" : "done";
  return {
    id: "spend",
    title: t("settings.spend.title"),
    sub: t("settings.spend.sub"),
    question: t("settings.spend.question"),
    span: 3,
    state: panelState(r),
    problem: r.problem,
    retry: () => void useSpend.getState().load(),
    standing,
    word: s ? (cap === undefined ? t("settings.spend.noCap") : near ? t("settings.spend.near") : t("settings.spend.under")) : undefined,
    tag: t("settings.estTag"),
    glance: s ? (
      <Glance
        figure={
          <>
            <b>{usd(spent)}</b>
            <small>{cap !== undefined ? t("settings.spend.ofCap", { cap: usd(cap) }) : t("settings.spend.noCapLine")}</small>
          </>
        }
        line={t("settings.spend.month", { month: s.month })}
        extra={cap !== undefined && cap > 0 ? <Meter value={spent / cap} warn={near} label={t("settings.spend.meter", { spent: usd(spent), cap: usd(cap) })} /> : null}
      />
    ) : null,
    detail: () => <SpendDetail />,
    about: () => <SpendAbout />,
  };
}

function SpendDetail() {
  const s = useSpend((r) => r.value);
  const writes = useWrites();
  const [own, setOwn] = useState("");
  const near = useNear(s ? s.spent_usd + s.held_usd : 0, s?.month_usd);
  if (!s) return null;
  const cap = s.month_usd;
  const spent = s.spent_usd + s.held_usd;
  const set = (v: number | null) =>
    void writes.run("cap", async () => {
      useSpend.getState().put(await api.setGlobalSpend(v));
    });
  const known = cap === undefined ? NONE : (CAPS as readonly number[]).includes(cap) ? String(cap) : OWN;
  const options: Choice<string>[] = [
    ...CAPS.map((c) => ({ value: String(c), label: usd(c), hint: c === CAP_SUGGESTED ? t("settings.spend.suggested") : undefined })),
    { value: OWN, label: cap !== undefined && known === OWN ? usd(cap) : t("settings.spend.own"), hint: t("settings.spend.ownHint") },
    { value: NONE, label: t("settings.spend.none"), hint: t("settings.spend.noneHint") },
  ];
  const ownValue = Number(own);
  return (
    <>
      <Section title={t("settings.spend.now")}>
        <p className="lm-st-now">
          <b>{usd(spent, true)}</b>
          <span>{cap !== undefined ? t("settings.spend.ofCapLong", { cap: usd(cap), month: s.month }) : t("settings.spend.noCapLong", { month: s.month })}</span>
        </p>
        {cap !== undefined && cap > 0 ? <Meter value={spent / cap} warn={near} label={t("settings.spend.meter", { spent: usd(spent), cap: usd(cap) })} /> : null}
        {s.held_usd > 0 ? <p className="lm-st-hint">{t("settings.spend.held", { held: usd(s.held_usd, true) })}</p> : null}
      </Section>
      <Section title={t("settings.spend.cap")} hint={t("settings.spend.capHint")}>
        <Options
          label={t("settings.spend.cap")}
          value={known}
          options={options}
          busy={writes.busy === "cap"}
          onChoose={(v) => {
            if (v === NONE) set(null);
            else if (v !== OWN) set(Number(v));
            else setOwn(cap !== undefined ? String(cap) : "");
          }}
        />
        <form
          className="lm-st-acts"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number.isFinite(ownValue) && ownValue > 0) set(Math.round(ownValue * 100) / 100);
          }}
        >
          <Field label={t("settings.spend.ownLabel")}>
            {(p) => <input {...p} className="lm-st-input" inputMode="decimal" type="number" min={1} step={1} value={own} onChange={(e) => setOwn(e.target.value)} />}
          </Field>
          <button type="submit" className="lm-btn lm-st-mini" disabled={!(Number.isFinite(ownValue) && ownValue > 0) || writes.busy === "cap"}>
            {t("settings.spend.setOwn")}
          </button>
        </form>
        <Refused reason={writes.refused.cap} what={t("settings.spend.what")} />
      </Section>
      <Section title={t("settings.spend.metered")}>
        {s.metered.length ? (
          <p className="lm-st-hint">{t("settings.spend.meteredList", { list: s.metered.map(engineName).join(comma()) })}</p>
        ) : (
          <p className="lm-st-hint">{t("settings.spend.meteredNone")}</p>
        )}
        {s.unmetered.length ? (
          <ul className="lm-st-list">
            {s.unmetered.map((u) => (
              <li key={u.engine} className="lm-st-item" data-bare="">
                <span className="lm-st-item__words">
                  <b>{engineName(u.engine)}</b>
                  <small dir={wordsDir(u.why)}>{u.why}</small>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>
    </>
  );
}

function SpendAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.spend.about.lead")}</p>
      <p>{t("settings.spend.about.stop")}</p>
      <p>{t("settings.spend.about.est")}</p>
      <p>{t("settings.spend.about.near")}</p>
      <p>{t("settings.spend.about.project")}</p>
    </>
  );
}
