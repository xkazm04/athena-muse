// Settings, Think lab (ADR 0101): what she may use while the person designs. Pictures and looking things up
// are where a design's own question leads ("she has no image tool"), drafting ahead is what she does unasked.
// Only what the daemon answers is shown, each with its range.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { UsageSetting } from "../../lib/contract";
import { andList } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { Field, Glance, Options, Refused, Section, Switch } from "./parts";
import { createRead, panelState, useWrites, type Writes } from "./reads";
import type { ItemDef } from "./types";

export const useLabSettings = createRead(() => api.usageSettings());

const KEYS = {
  pictures: ["pictures_generator", "pictures_openai_month_max", "pictures_openai_quality", "lab_pictures", "lab_pictures_max", "making_pictures_round", "making_pictures_max", "pictures_at_once", "pictures_generated_bytes_max"],
  search: ["search_with", "lab_lookups_max"],
  ahead: ["lab_ahead", "lab_drafts_max", "lab_asks_ready"],
} as const;
type Key = (typeof KEYS)[keyof typeof KEYS][number];
/** Said only while pictures are drawn on the person's own key: they cost money there and nowhere else. */
const ON_KEY: ReadonlySet<Key> = new Set<Key>(["pictures_openai_month_max", "pictures_openai_quality"]);

const LABEL: Record<Key, MessageKey> = {
  pictures_generator: "settings.lab.pictures_generator",
  pictures_openai_month_max: "settings.lab.pictures_openai_month_max",
  pictures_openai_quality: "settings.lab.pictures_openai_quality",
  pictures_at_once: "settings.lab.pictures_at_once",
  making_pictures_round: "settings.lab.making_pictures_round",
  making_pictures_max: "settings.lab.making_pictures_max",
  lab_pictures: "settings.lab.lab_pictures",
  lab_pictures_max: "settings.lab.lab_pictures_max",
  pictures_generated_bytes_max: "settings.lab.pictures_generated_bytes_max",
  search_with: "settings.lab.search_with",
  lab_lookups_max: "settings.lab.lab_lookups_max",
  lab_ahead: "settings.lab.lab_ahead",
  lab_drafts_max: "settings.lab.lab_drafts_max",
  lab_asks_ready: "settings.lab.lab_asks_ready",
};
const CHOICE: Record<string, MessageKey> = {
  none: "settings.lab.choice.none",
  engine: "settings.lab.choice.engine",
  claude_code: "settings.lab.choice.claude_code",
  codex: "settings.lab.choice.codex",
  openai: "settings.lab.choice.openai",
  low: "settings.lab.choice.low",
  medium: "settings.lab.choice.medium",
  high: "settings.lab.choice.high",
  xhigh: "settings.lab.choice.xhigh",
  max: "settings.lab.choice.max",
};

/** What a tool stands at: on, off, or not known because this daemon has no setting for it. */
const draws = (all: readonly UsageSetting[]) => {
  const by = all.find((s) => s.key === "pictures_generator");
  return by ? by.value !== "none" && all.find((s) => s.key === "lab_pictures")?.value !== false : null;
};
const looks = (all: readonly UsageSetting[]) => {
  const most = all.find((s) => s.key === "lab_lookups_max");
  return most ? Number(most.value) > 0 : null;
};
const ahead = (all: readonly UsageSetting[]) => {
  const on = all.find((s) => s.key === "lab_ahead");
  return on ? on.value === true : null;
};

export function useLabItem(): ItemDef {
  const read = useLabSettings();
  const { load } = read;
  useEffect(() => void load(), [load]);
  const all = read.value ?? [];
  const may = ([["settings.lab.may.pictures", draws(all)], ["settings.lab.may.search", looks(all)], ["settings.lab.may.ahead", ahead(all)]] as const).flatMap(([k, on]) => (on ? [t(k)] : []));
  return {
    id: "lab",
    title: t("lab.title"),
    question: t("settings.lab.question"),
    span: 4,
    state: panelState(read),
    problem: read.problem,
    retry: () => void load(),
    glance: <Glance figure={t("settings.lab.figure", { on: may.length })} line={may.length ? t("settings.lab.may", { what: andList(may) }) : t("settings.lab.may.none")} />,
    detail: () => <Detail all={all} />,
    about: () => (
      <>
        <p>{t("settings.lab.about")}</p>
        <p>{t("settings.lab.about.cost")}</p>
      </>
    ),
  };
}

function Detail({ all }: { all: readonly UsageSetting[] }) {
  const writes = useWrites();
  const onKey = all.find((s) => s.key === "pictures_generator")?.value === "openai";
  const part = (keys: readonly Key[]) =>
    keys.flatMap((key) => {
      if (ON_KEY.has(key) && !onKey) return [];
      const s = all.find((x) => x.key === key);
      return s ? [<One key={key} name={key} setting={s} writes={writes} />] : [];
    });
  const parts = [
    { title: t("settings.lab.pictures"), hint: t("settings.lab.pictures.hint"), body: part(KEYS.pictures) },
    { title: t("settings.lab.search"), hint: t("settings.lab.search.hint"), body: part(KEYS.search) },
    { title: t("settings.lab.ahead"), hint: t("settings.lab.ahead.hint"), body: part(KEYS.ahead) },
  ];
  return (
    <>
      {parts.map((p) =>
        p.body.length ? (
          <Section key={p.title} title={p.title} hint={p.hint}>
            {p.body}
          </Section>
        ) : null,
      )}
    </>
  );
}

function One({ name, setting, writes }: { name: Key; setting: UsageSetting; writes: Writes }) {
  const label = t(LABEL[name]);
  const put = (value: UsageSetting["value"]) => writes.run(name, async () => (useLabSettings.getState().put(await api.setUsageSetting(name, value ?? null)), true));
  const busy = writes.busy === name;
  return (
    <>
      {setting.kind === "flag" ? (
        <Switch on={setting.value === true} label={label} onChange={(on) => void put(on)} busy={busy} />
      ) : setting.kind === "choice" ? (
        <Options
          label={label}
          value={String(setting.value)}
          options={(setting.choices ?? []).map((c) => ({ value: c, label: CHOICE[c] ? t(CHOICE[c]!) : c }))}
          onChoose={(v) => void put(v)}
          busy={busy}
        />
      ) : (
        <Amount label={label} setting={setting} busy={busy} onSet={put} />
      )}
      <Refused reason={writes.refused[name]} what={label} />
    </>
  );
}

/** A number within the daemon's range, kept once it is sent. */
export function Amount({ label, setting, busy, onSet }: { label: string; setting: UsageSetting; busy: boolean; onSet: (n: number) => Promise<unknown> }) {
  const now = Number(setting.value);
  const [own, setOwn] = useState<string | null>(null);
  const n = Number(own);
  const ok = own !== null && own !== "" && n !== now && Number.isInteger(n) && n >= (setting.min ?? 0) && n <= (setting.max ?? Infinity);
  return (
    <form
      className="lm-st-acts"
      onSubmit={(e) => {
        e.preventDefault();
        // a number that was refused stays as it was typed
        if (ok) void onSet(n).then((kept) => kept && setOwn(null));
      }}
    >
      <Field label={label} hint={setting.min !== undefined && setting.max !== undefined ? t("settings.lab.range", { min: setting.min, max: setting.max }) : undefined}>
        {(p) => <input {...p} className="lm-st-input" type="number" inputMode="numeric" min={setting.min} max={setting.max} step={1} value={own ?? String(now)} onChange={(e) => setOwn(e.target.value)} />}
      </Field>
      <button type="submit" className="lm-btn lm-st-mini" disabled={!ok || busy}>
        {t("settings.lab.set")}
      </button>
    </form>
  );
}
