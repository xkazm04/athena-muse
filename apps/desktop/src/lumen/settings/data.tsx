// Settings · Your data: where it lives (one folder on this computer), taking it along (the export, ADR 0041
// and docs/features/export.md: never a key, a token or a secret), how long her memory of conversations is
// kept, and erasing a project with everything she remembers of it. There is no "erase everything" route:
// the page says how, in words, rather than offer a button the daemon does not have.

import { useEffect, useState } from "react";
import { HoldButton } from "../shell/parts";
import * as api from "../../lib/api";
import { EPISODE_DAYS_MAX, TIDY_CALLS_A_DAY, type ExportBundle, type SpaceSummary } from "../../lib/contract";
import { isClosed, useMain } from "../../main/store";
import { ErasedLeft, useFound } from "../places/parts";
import { t, wordsDir } from "../locale/t";
import { useLabSettings } from "./lab";
import { Field, Glance, Options, Refused, Section, Switch, saveFile } from "./parts";
import { createRead, useWrites } from "./reads";
import type { ItemDef } from "./types";

/** The retention choices, in days; "keep" keeps every exchange. */
const KEEP = [30, 90, 365] as const;

export function useDataItem(): ItemDef {
  const view = useMain((s) => s.settings);
  const problem = useMain((s) => s.settingsProblem);
  const loadSettings = useMain((s) => s.loadSettings);
  const spaces = useMain((s) => s.spaces);
  const days = view?.memory?.episode_days;
  return {
    id: "data",
    title: t("settings.data.title"),
    sub: t("settings.data.sub"),
    question: t("settings.data.question"),
    span: 4,
    state: !view ? (problem ? "error" : "loading") : problem ? "partial" : "ready",
    problem,
    retry: () => void loadSettings(),
    glance: view ? (
      <Glance
        figure={
          <>
            <b>{t("settings.data.projects", { n: spaces.length })}</b>
            <small>{days ? t("settings.data.keepsDays", { n: days }) : t("settings.data.keepsAll")}</small>
          </>
        }
        line={view.data_dir ? t("settings.data.onDisk") : t("settings.data.inMemory")}
      />
    ) : null,
    detail: () => <DataDetail />,
    about: () => <DataAbout />,
  };
}

function DataDetail() {
  const view = useMain((s) => s.settings);
  const spaces = useMain((s) => s.spaces);
  const { list, box, foot } = useFound(spaces);
  if (!view) return null;
  return (
    <>
      <Section title={t("settings.data.where")} hint={t("settings.data.where.hint")}>
        {view.data_dir ? <code className="lm-st-code">{view.data_dir}</code> : <p className="lm-st-hint">{t("settings.data.noFolder")}</p>}
      </Section>
      <Export />
      <Retention />
      <Tidying />
      <ProjectsMax />
      <Section title={t("settings.data.erase")} hint={t("settings.data.erase.hint")}>
        <ErasedLeft />
        {box}
        {spaces.length ? (
          <>
            <ul className="lm-st-list">
              {list.map((s) => (
                <EraseRow key={s.id} space={s} />
              ))}
            </ul>
            {foot}
          </>
        ) : (
          <p className="lm-st-hint">{t("settings.data.noProjects")}</p>
        )}
        <p className="lm-st-hint">{t("settings.data.eraseAll")}</p>
      </Section>
    </>
  );
}

function Export() {
  const writes = useWrites();
  const [done, setDone] = useState<ExportBundle["manifest"] | null>(null);
  const take = () =>
    void writes.run("export", async () => {
      const bundle = await api.exportAll();
      const day = (bundle.manifest.exported || new Date().toISOString()).slice(0, 10);
      saveFile(`athena-export-${day}.json`, JSON.stringify(bundle, null, 2));
      setDone(bundle.manifest);
    });
  const rows = done ? Object.values(done.sections).reduce((a, b) => a + b, 0) : 0;
  return (
    <Section title={t("settings.data.export")} hint={t("settings.data.export.hint")}>
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={writes.busy === "export"} onClick={take}>
          {writes.busy === "export" ? t("settings.data.exporting") : t("settings.data.exportGo")}
        </button>
      </div>
      {done ? (
        <div className="lm-st-sec" role="status">
          <p className="lm-st-ok">{t("settings.data.exported", { n: rows, sections: Object.keys(done.sections).length })}</p>
          {done.left_out.length ? (
            <>
              <h3>{t("settings.data.leftOut")}</h3>
              <dl className="lm-st-facts">
                {done.left_out.map((l) => (
                  <div key={l.what} style={{ display: "contents" }}>
                    <dt>{l.what}</dt>
                    <dd dir={wordsDir(l.why)}>{l.why}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : null}
        </div>
      ) : null}
      <Refused reason={writes.refused.export} what={t("settings.data.export")} />
    </Section>
  );
}

function Retention() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const writes = useWrites();
  const [own, setOwn] = useState("");
  if (!view) return null;
  const days = view.memory?.episode_days;
  const set = (d: number | null) =>
    void writes.run("days", async () => {
      putSettings(await api.setEpisodeDays(d));
    });
  const value = days === undefined ? "keep" : (KEEP as readonly number[]).includes(days) ? String(days) : "own";
  const n = Number(own);
  const ok = Number.isInteger(n) && n >= 1 && n <= EPISODE_DAYS_MAX;
  return (
    <Section title={t("settings.data.memory")} hint={t("settings.data.memory.hint")}>
      <Options
        label={t("settings.data.memory")}
        value={value}
        cols={2}
        busy={writes.busy === "days"}
        options={[
          { value: "keep", label: t("settings.data.keepAll"), hint: t("settings.data.keepAll.hint") },
          ...KEEP.map((d) => ({ value: String(d), label: t("settings.data.days", { n: d }) })),
          ...(value === "own" && days ? [{ value: "own", label: t("settings.data.days", { n: days }) }] : []),
        ]}
        onChoose={(v) => (v === "keep" ? set(null) : v !== "own" ? set(Number(v)) : undefined)}
      />
      <form
        className="lm-st-acts"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) set(n);
        }}
      >
        <Field label={t("settings.data.ownDays", { max: EPISODE_DAYS_MAX })}>
          {(p) => <input {...p} className="lm-st-input" type="number" inputMode="numeric" min={1} max={EPISODE_DAYS_MAX} step={1} value={own} onChange={(e) => setOwn(e.target.value)} />}
        </Field>
        <button type="submit" className="lm-btn lm-st-mini" disabled={!ok || writes.busy === "days"}>
          {t("settings.data.setDays")}
        </button>
      </form>
      <Refused reason={writes.refused.days} what={t("settings.data.memory")} />
    </Section>
  );
}

/** Whether she goes over what was said once a day and tidies her memory (ADR 0180), and what it costs at most. */
function Tidying() {
  const settings = useLabSettings();
  const { load } = settings;
  useEffect(() => void load(), [load]);
  const writes = useWrites();
  const on = settings.value?.find((s) => s.key === "memory_tidy")?.value;
  if (on === undefined) return null;
  const turn = (next: boolean) => void writes.run("tidy", async () => settings.put(await api.setUsageSetting("memory_tidy", next)));
  return (
    <Section title={t("settings.data.tidy")} hint={t("settings.data.tidy.hint", { n: TIDY_CALLS_A_DAY })}>
      <Switch label={t("settings.data.tidy.on")} on={on === true} busy={writes.busy === "tidy"} onChange={turn} />
      <Refused reason={writes.refused.tidy} what={t("settings.data.tidy")} />
    </Section>
  );
}

/** The range the daemon takes for `projects_max`. */
const useLimitRange = createRead(async () => (await api.usageSettings()).find((s) => s.key === "projects_max") ?? null);

/** How many projects may be open at once (the usage setting `projects_max`); closed ones do not count. */
function ProjectsMax() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const spaces = useMain((s) => s.spaces);
  const range = useLimitRange((s) => s.value);
  const load = useLimitRange((s) => s.load);
  const writes = useWrites();
  const [own, setOwn] = useState("");
  useEffect(() => void load(), [load]);
  if (!view) return null;
  const n = Number(own);
  const ok = Number.isInteger(n) && n >= (range?.min ?? 1) && n <= (range?.max ?? Infinity);
  const set = () =>
    void writes.run("limit", async () => {
      await api.setUsageSetting("projects_max", n);
      putSettings(await api.settings());
      setOwn("");
    });
  return (
    <Section title={t("settings.data.limit")} hint={t("settings.data.limit.hint")}>
      <p className="lm-st-hint">{t("settings.data.limit.now", { n: spaces.filter((s) => !isClosed(s)).length, max: view.projects_max })}</p>
      <form
        className="lm-st-acts"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) set();
        }}
      >
        <Field label={range ? t("settings.data.limit.own", { min: range.min ?? 0, max: range.max ?? 0 }) : t("settings.data.limit")}>
          {(p) => <input {...p} className="lm-st-input" type="number" inputMode="numeric" min={range?.min} max={range?.max} step={1} value={own} onChange={(e) => setOwn(e.target.value)} />}
        </Field>
        <button type="submit" className="lm-btn lm-st-mini" disabled={!ok || writes.busy === "limit"}>
          {t("settings.data.limit.set")}
        </button>
      </form>
      <Refused reason={writes.refused.limit} what={t("settings.data.limit")} />
    </Section>
  );
}

function EraseRow({ space }: { space: SpaceSummary }) {
  const eraseSpace = useMain((s) => s.eraseSpace);
  const writes = useWrites();
  const [asking, setAsking] = useState(false);
  const n = space.counts.episodes + space.counts.facts;
  return (
    <li className="lm-st-item" data-bare="">
      <span className="lm-st-item__words">
        <b dir="auto">{space.name}</b>
        <small>{t("settings.data.remembers", { n })}</small>
      </span>
      <span className="lm-st-item__acts">
        {!asking ? (
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {t("settings.data.eraseOne")}
          </button>
        ) : null}
      </span>
      {asking ? (
        <div className="lm-st-item__more" role="group" aria-label={t("settings.data.eraseAsk", { name: space.name })}>
          <p className="lm-st-warn">{t("settings.data.eraseWhy", { name: space.name, n })}</p>
          <div className="lm-st-acts">
            <HoldButton
              disabled={writes.busy === "erase"}
              onDone={() =>
                void writes.run(
                  "erase",
                  () => eraseSpace(space.id),
                  () => setAsking(false),
                )
              }
            >
              {t("settings.data.holdErase")}
            </HoldButton>
            <button type="button" className="lm-btn lm-st-mini" onClick={() => setAsking(false)}>
              {t("settings.data.keep")}
            </button>
          </div>
        </div>
      ) : null}
      {writes.refused.erase ? (
        <div className="lm-st-item__more">
          <Refused reason={writes.codes.erase === "space_busy" ? t("settings.data.busy") : writes.refused.erase} what={t("settings.data.eraseWhat", { name: space.name })} />
        </div>
      ) : null}
    </li>
  );
}

function DataAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.data.about.lead")}</p>
      <p>{t("settings.data.about.move")}</p>
      <p>{t("settings.data.about.export")}</p>
      <p>{t("settings.data.about.erase")}</p>
    </>
  );
}
