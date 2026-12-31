// What the ways to show "The two of us" share: what she calls the person, who speaks first, the ready styles, what waits
// for a signature, and the ways of working she kept.

import { useState } from "react";
import { PERSON_NAME_MAX, type WritingTone } from "../../../../../lib/contract";
import { t } from "../../../../locale/t";
import { PRESETS, presetOf } from "../../../../setup/tone";
import { Refusal } from "../../../parts";
import { Waiting } from "../../kit";
import { useAthena } from "../../store";
import { Pick } from "../days/DaysTable";
import { type Area, AREAS, FIRSTS, useAsks, useCalls } from "./how";

/** What she calls the person, and whether she speaks first. */
export function Calls() {
  const { ready, name, typing, changed, write, keep, first, speak, why } = useCalls();
  if (!ready) return null;
  return (
    <div className="lm-ath-ways">
      <form onSubmit={(e) => (e.preventDefault(), keep())}>
        <label>
          <span>{t("athena.us.name")}</span>
          <input dir="auto" autoComplete="given-name" maxLength={PERSON_NAME_MAX} placeholder={t("athena.us.name.none")} value={name} onChange={(e) => write(e.target.value)} />
        </label>
        {changed ? (
          <button type="submit" className="lm-ath-do" data-first="">
            {t("athena.right.keep")}
          </button>
        ) : null}
      </form>
      {typing ? <p className="lm-ath-quiet">{t("athena.us.name.why")}</p> : null}
      <div role="group" aria-label={t("athena.us.first")}>
        <span>{t("athena.us.first")}</span>
        <div className="lm-ath-spans">
          {FIRSTS.map((v) => (
            <button key={v} type="button" aria-pressed={first === v} onClick={() => speak(v)}>
              {t(`athena.us.first.pick.${v}`)}
            </button>
          ))}
        </div>
      </div>
      <p className="lm-ath-quiet">{t(`athena.us.first.is.${first}`)}</p>
      <Refusal text={why} />
    </div>
  );
}

export function Styles({ d, onWear }: { d: WritingTone; onWear: (d: WritingTone) => void }) {
  return (
    <div className="lm-ath-spans" role="group" aria-label={t("athena.us.styles")}>
      {PRESETS.map((p) => (
        <button key={p.id} type="button" aria-pressed={presetOf(d)?.id === p.id} onClick={() => onWear(p.d)}>
          {t(p.name)}
        </button>
      ))}
    </div>
  );
}

/** What she never does without a signature: a table, sieved by where it holds in its own head. */
export function Asks() {
  const { rules, asks } = useAsks();
  const [area, setArea] = useState<Area | "">("");
  if (!rules.data) return <Waiting part={rules} />;
  return (
    <table className="lm-ath-asks">
      <thead>
        <tr>
          <th scope="col">{t("athena.us.rules.what", { n: asks.length })}</th>
          <th scope="col">
            <Pick name={t("athena.us.rules.where")} value={area} onPick={(v) => setArea(v as Area | "")}>
              {AREAS.filter((a) => asks.some((r) => r.area === a)).map((a) => (
                <option key={a} value={a}>
                  {t(`athena.us.area.${a}`)}
                </option>
              ))}
            </Pick>
          </th>
        </tr>
      </thead>
      <tbody>
        {asks
          .filter((r) => !area || r.area === area)
          .map((r) => (
            <tr key={r.covers} data-ref={r.covers} title={r.reason}>
              <td>
                <bdi>{r.covers}</bdi>
              </td>
              <td>{t(`athena.us.area.${r.area}`)}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}

/** The ways of working she keeps from projects that are done; nothing where there is none. */
export function KeptWays() {
  const ways = useAthena((s) => s.ways);
  if (!ways.data?.length) return <Waiting part={{ data: ways.data ?? (ways.problem ? null : true), problem: ways.problem }} />;
  return (
    <section className="lm-ath-rules">
      <h3>{t("athena.us.ways")}</h3>
      <ul>
        {ways.data.map((w) => (
          <li key={w.id} data-ref={w.title}>
            <span dir="auto">{w.title}</span> <small>{w.runs ? t("athena.us.ways.used", { n: w.runs }) : t("athena.us.ways.unused")}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
