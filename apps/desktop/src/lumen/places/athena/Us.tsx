// The two of us (ADR 0197): what always holds with the room that is left, how she writes and what she calls the person,
// what she never does without a signature, and the ways of working she kept.

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../../../lib/api";
import { type MannerCheckins, PERSON_NAME_MAX, TONE_DIAL_MAX, type WritingTone } from "../../../lib/contract";
import { reasonOf, useMain } from "../../../main/store";
import { t, wordsDir } from "../../locale/t";
import { CALM, DIALS, PRESETS, presetOf, reply, toneName } from "../../setup/tone";
import { Refusal } from "../parts";
import { Always } from "./facts";
import { Teach, Waiting } from "./kit";
import { readUs, useAthena } from "./store";

export function Us() {
  const facts = useAthena((s) => s.facts);
  useEffect(() => void readUs(), []);
  return (
    <>
      <div className="lm-ath-scroll">
        <section className="lm-ath-part" data-yours="">
          <h3>{t("athena.agreed")}</h3>
          {facts.data ? <Always standing={facts.data.standing ?? []} room={facts.data.room} none={t("athena.agreed.none")} /> : null}
          <Waiting part={facts} />
        </section>
        <Manner />
        <Ways />
        <div className="lm-ath-pair">
          <Rules />
        </div>
      </div>
      <Teach most={2} />
    </>
  );
}

const FIRSTS: readonly MannerCheckins[] = ["off", "sometimes", "often"];
/** A dial that is still being moved is not stored at each step of it. */
const SETTLES_MS = 450;

/** How she writes: by its name, by what she would say, by the ready ones and by its four dials. What is moved is stored by itself. */
export function Manner() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const stored = view?.tone?.writing ?? CALM;
  const [moved, setMoved] = useState<WritingTone | null>(null);
  const [why, setWhy] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const store = useCallback(
    async (writing: WritingTone) => {
      try {
        putSettings(await api.setTone({ writing }));
        setWhy("");
      } catch (e) {
        setWhy(reasonOf(e, t("athena.act.problem")));
      }
      setMoved(null);
    },
    [putSettings],
  );
  const d = moved ?? stored;
  if (!view) return <Waiting part={{ data: null, problem: "" }} />;
  return (
    <section className="lm-ath-manner">
      <h3>{toneName(d)}</h3>
      <figure>
        <figcaption>{t("athena.us.when", { situation: t("setup.tone.situation") })}</figcaption>
        <blockquote aria-live="polite">{reply(d)}</blockquote>
      </figure>
      <div className="lm-ath-styles" role="group" aria-label={t("athena.us.styles")}>
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="lm-ath-do"
            aria-pressed={presetOf(d)?.id === p.id}
            onClick={() => {
              clearTimeout(timer.current);
              setMoved({ ...p.d });
              void store({ ...p.d });
            }}
          >
            {t(p.name)}
          </button>
        ))}
      </div>
      <div className="lm-ath-dials">
        {DIALS.map(({ k, label, words }) => (
          <label key={k}>
            <span>{t(label)}</span>
            <input
              type="range"
              min={0}
              max={TONE_DIAL_MAX}
              step={1}
              value={d[k]}
              aria-valuetext={t(words[d[k]]!)}
              onChange={(e) => {
                const next = { ...d, [k]: Number(e.target.value) };
                setMoved(next);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => void store(next), SETTLES_MS);
              }}
            />
            <em>{t(words[d[k]]!)}</em>
          </label>
        ))}
      </div>
      <Refusal text={why} />
    </section>
  );
}

/** What she calls the person, and whether she speaks first. */
export function Ways() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const kept = view?.person?.name ?? "";
  const [own, setOwn] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const name = own ?? kept;
  const store = async (run: () => ReturnType<typeof api.setPerson>) => {
    try {
      putSettings(await run());
      setWhy("");
      setOwn(null);
    } catch (e) {
      setWhy(reasonOf(e, t("athena.act.problem")));
    }
  };
  if (!view) return null;
  return (
    <section className="lm-ath-ways">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() !== kept) void store(() => api.setPerson({ name: name.trim() }));
        }}
      >
        <label>
          <span>{t("athena.us.name")}</span>
          <input dir="auto" autoComplete="given-name" maxLength={PERSON_NAME_MAX} placeholder={t("athena.us.name.none")} value={name} onChange={(e) => setOwn(e.target.value)} />
        </label>
        {name.trim() !== kept ? (
          <button type="submit" className="lm-ath-do" data-first="">
            {t("athena.right.keep")}
          </button>
        ) : null}
      </form>
      {own !== null ? <p className="lm-ath-quiet">{t("athena.us.name.why")}</p> : null}
      <div role="group" aria-label={t("athena.us.first")}>
        <span>{t("athena.us.first")}</span>
        {FIRSTS.map((v) => (
          <button key={v} type="button" className="lm-ath-do" aria-pressed={view.manner.checkins === v} onClick={() => void store(() => api.setManner({ checkins: v }))}>
            {t(`athena.us.first.pick.${v}`)}
          </button>
        ))}
      </div>
      <p className="lm-ath-quiet">{t(`athena.us.first.is.${view.manner.checkins}`)}</p>
      <Refusal text={why} />
    </section>
  );
}

/** So many of what she asks first about are told at once. */
const RULES = 4;

/** What she never does without a signature, and the ways of working she keeps from projects that are done. */
export function Rules() {
  const rules = useAthena((s) => s.rules);
  const ways = useAthena((s) => s.ways);
  const [all, setAll] = useState(false);
  const asks = [...new Set((rules.data ?? []).filter((r) => r.source === "catalog").map((r) => r.covers))];
  return (
    <>
      <section className="lm-ath-rules">
        <h3>{t("athena.us.rules")}</h3>
        <Waiting part={rules} />
        <ul>
          {(all ? asks : asks.slice(0, RULES)).map((c) => (
            <li key={c} dir={wordsDir(c)}>
              {c}
            </li>
          ))}
        </ul>
        {asks.length > RULES ? (
          <button type="button" className="lm-ath-do" aria-expanded={all} onClick={() => setAll((a) => !a)}>
            {all ? t("athena.us.rules.fewer") : t("athena.us.rules.all", { n: asks.length })}
          </button>
        ) : null}
      </section>
      <section className="lm-ath-rules">
        <h3>{t("athena.us.ways")}</h3>
        <Waiting part={ways} />
        {ways.data?.length ? (
          <ul>
            {ways.data.map((w) => (
              <li key={w.id}>
                <span dir="auto">{w.title}</span> <small>{w.runs ? t("athena.us.ways.used", { n: w.runs }) : t("athena.us.ways.unused")}</small>
              </li>
            ))}
          </ul>
        ) : ways.data ? (
          <p className="lm-ath-quiet">{t("athena.us.ways.none")}</p>
        ) : null}
      </section>
    </>
  );
}
