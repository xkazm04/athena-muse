// Settings · Manner and tone: how Athena writes to the person (ADR 0040, 0082, 0090). Four writing dials
// (warmth, brevity, challenge, initiative) store with the manner they map to, so her instructions follow;
// a sample reply shows the dials at once, before anything is kept. What she calls the person stands here, too
// (ADR 0110). Check-ins are the manner's own and stay
// off by default: she never starts an emotional check-in, whatever they say. A twin keeps its own dials.

import { useState } from "react";
import * as api from "../../lib/api";
import type { MannerCheckins, WritingTone } from "../../lib/contract";
import { PERSON_NAME_MAX, TONE_DIAL_MAX } from "../../lib/contract";
import { useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { CALM, DIALS, PRESETS, presetOf, reply, toneName, toneWords } from "../setup/tone";
import { Field, Glance, Options, Refused, Section } from "./parts";
import { useWrites } from "./reads";
import type { ItemDef } from "./types";

export const CHECKINS: Record<MannerCheckins, [MessageKey, MessageKey]> = {
  off: ["settings.manner.checkins.off", "settings.manner.checkins.off.hint"],
  sometimes: ["settings.manner.checkins.sometimes", "settings.manner.checkins.sometimes.hint"],
  often: ["settings.manner.checkins.often", "settings.manner.checkins.often.hint"],
};

const same = (a: WritingTone, b: WritingTone) => DIALS.every(({ k }) => a[k] === b[k]);

export function useMannerItem(): ItemDef {
  const view = useMain((s) => s.settings);
  const problem = useMain((s) => s.settingsProblem);
  const loadSettings = useMain((s) => s.loadSettings);
  const d = view?.tone?.writing ?? CALM;
  return {
    id: "manner",
    title: t("settings.manner.title"),
    sub: t("settings.manner.sub"),
    question: t("settings.manner.question"),
    span: 3,
    state: !view ? (problem ? "error" : "loading") : problem ? "partial" : "ready",
    problem,
    retry: () => void loadSettings(),
    glance: view ? <Glance figure={<b>{toneName(d)}</b>} line={t("settings.manner.line", { words: toneWords(d), checkins: t(CHECKINS[view.manner.checkins][0]).toLowerCase() })} /> : null,
    detail: () => <MannerDetail />,
    about: () => <MannerAbout />,
  };
}

function MannerDetail() {
  if (!useMain((s) => s.settings)) return null;
  return (
    <>
      <Style />
      <CheckIns />
      <Name />
    </>
  );
}

/** How she writes: one of the ready ones or four dials, with a sample before anything is kept. */
export function Style() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const writes = useWrites();
  const stored = view?.tone?.writing ?? CALM;
  const [draft, setDraft] = useState<WritingTone | null>(null);
  if (!view) return null;
  const d = draft ?? stored;
  const changed = draft !== null && !same(draft, stored);
  const keep = () =>
    void writes.run("dials", async () => {
      putSettings(await api.setTone({ writing: { ...d } }));
      setDraft(null);
    });
  const preset = presetOf(d);
  return (
    <Section title={t("settings.manner.style")} hint={t("settings.manner.style.hint")}>
      <Options
        label={t("settings.manner.style")}
        value={preset?.id ?? "own"}
        cols={3}
        options={[
          ...PRESETS.map((p) => ({ value: p.id, label: t(p.name), hint: toneWords(p.d) })),
          ...(preset ? [] : [{ value: "own", label: t("setup.tone.p.own"), hint: toneWords(d) }]),
        ]}
        onChoose={(id) => {
          const p = PRESETS.find((x) => x.id === id);
          if (p) setDraft({ ...p.d });
        }}
      />
      <div className="lm-st-dials">
        {DIALS.map(({ k, label, words }) => (
          <label key={k} className="lm-st-dial">
            <span>{t(label)}</span>
            <em>{t(words[d[k]]!)}</em>
            <input
              className="lm-st-range"
              type="range"
              min={0}
              max={TONE_DIAL_MAX}
              step={1}
              value={d[k]}
              aria-valuetext={t(words[d[k]]!)}
              onChange={(e) => setDraft({ ...d, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <div className="lm-st-sample" aria-live="polite">
        <small>{t("settings.manner.sample", { situation: t("setup.tone.situation") })}</small>
        <p>{reply(d)}</p>
      </div>
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={!changed || writes.busy === "dials"} onClick={keep}>
          {writes.busy === "dials" ? t("settings.saving") : t("settings.manner.keep")}
        </button>
        <button type="button" className="lm-btn lm-st-mini" disabled={!changed} onClick={() => setDraft(null)}>
          {t("settings.manner.putBack")}
        </button>
        {changed ? <span className="lm-st-hint">{t("settings.manner.unsaved")}</span> : null}
      </div>
      <Refused reason={writes.refused.dials} what={t("settings.manner.style")} />
    </Section>
  );
}

function CheckIns() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const writes = useWrites();
  if (!view) return null;
  return (
    <Section title={t("settings.manner.checkins")} hint={t("settings.manner.checkins.hint")}>
      <Options
        label={t("settings.manner.checkins")}
        value={view.manner.checkins}
        cols={3}
        busy={writes.busy === "checkins"}
        options={(Object.keys(CHECKINS) as MannerCheckins[]).map((v) => ({ value: v, label: t(CHECKINS[v][0]), hint: t(CHECKINS[v][1]) }))}
        onChoose={(v) =>
          void writes.run("checkins", async () => {
            putSettings(await api.setManner({ checkins: v }));
          })
        }
      />
      <Refused reason={writes.refused.checkins} what={t("settings.manner.checkins")} />
    </Section>
  );
}

/** The name they gave in the first meeting, or give here. An empty one takes it away. */
export function Name() {
  const kept = useMain((s) => s.settings?.person?.name) ?? "";
  const putSettings = useMain((s) => s.putSettings);
  const writes = useWrites();
  const [own, setOwn] = useState<string | null>(null);
  const name = own ?? kept;
  const keep = () =>
    void writes.run("name", async () => {
      putSettings(await api.setPerson({ name: name.trim() }));
      setOwn(null);
    });
  return (
    <Section title={t("settings.manner.name")}>
      <form
        className="lm-st-acts"
        onSubmit={(e) => {
          e.preventDefault();
          keep();
        }}
      >
        <Field label={t("settings.manner.name.label")} hint={t("settings.manner.name.hint")}>
          {(p) => <input {...p} className="lm-st-input" dir="auto" autoComplete="given-name" maxLength={PERSON_NAME_MAX} value={name} onChange={(e) => setOwn(e.target.value)} />}
        </Field>
        <button type="submit" className="lm-btn lm-st-mini" data-primary="" disabled={name.trim() === kept || writes.busy === "name"}>
          {writes.busy === "name" ? t("settings.saving") : t("settings.manner.name.keep")}
        </button>
      </form>
      <Refused reason={writes.refused.name} what={t("settings.manner.name")} />
    </Section>
  );
}

function MannerAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.manner.about.lead")}</p>
      <p>{t("settings.manner.about.never")}</p>
      <p>{t("settings.manner.about.twins")}</p>
      <p>{t("settings.manner.about.voice")}</p>
    </>
  );
}
