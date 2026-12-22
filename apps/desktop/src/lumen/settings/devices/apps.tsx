// This computer's own apps, outside every project, and which of them it offers its paired computers
// (ADR 0026). Only the two program kinds; an offered app names the one folder files may come from. Whether
// it is offered, and that folder, are set when it is added and changed on its row. An access key is sealed
// by the daemon and never comes back. The screen never says how an app is spoken to.

import { useEffect, useState } from "react";
import * as api from "../../../lib/api";
import { DEVICE_APPS_MAX, type App, type AppKind, type AppNew, type AppPatch, type AppStatus } from "../../../lib/contract";
import { t, wordsDir, type MessageKey } from "../../locale/t";
import { Field, Options, Refused, Section, Switch } from "../parts";
import { createRead, useWrites } from "../reads";
import { Chip } from "./parts";
import type { Tone } from "./words";

export const useDeviceApps = createRead(() => api.deviceApps());

/** The kinds that run as a program: only these have tools and can be offered to another computer. */
type ProcessKind = Extract<AppKind, "mcp_http" | "mcp_stdio">;
const KINDS: readonly ProcessKind[] = ["mcp_http", "mcp_stdio"];

const KIND_WORD: Readonly<Record<AppKind, MessageKey>> = {
  mcp_http: "settings.devices.apps.kind.http",
  mcp_stdio: "settings.devices.apps.kind.tool",
  website: "settings.devices.apps.kind.website",
  local_page: "settings.devices.apps.kind.page",
};
const KIND_HINT: Readonly<Record<ProcessKind, MessageKey>> = {
  mcp_http: "settings.devices.apps.kind.http.hint",
  mcp_stdio: "settings.devices.apps.kind.tool.hint",
};

/** What the last look found. Not looked at yet is never "fine". */
const STATUS: Readonly<Record<AppStatus, [MessageKey, Tone]>> = {
  ok: ["settings.devices.apps.status.ok", "good"],
  unreachable: ["settings.devices.apps.status.unreachable", "warn"],
  refused: ["settings.devices.apps.status.refused", "bad"],
  unchecked: ["settings.devices.apps.status.unchecked", undefined],
};

/** The tool kind's command: one argument per line; a single line is split at its spaces. */
export function argvOf(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 1) return lines[0]!.split(/\s+/);
  return lines;
}

interface AppForm {
  address: string;
  key: string;
  command: string;
  label: string;
  outputDir: string;
  offered: boolean;
}

const EMPTY_FORM: AppForm = { address: "", key: "", command: "", label: "", outputDir: "", offered: false };

/** The POST body for one kind: an address and an optional key for the app here, argv for the tool. */
export function bodyOf(kind: ProcessKind, form: AppForm): AppNew {
  const body: AppNew = { kind };
  if (kind === "mcp_stdio") body.argv = argvOf(form.command);
  else body.address = form.address.trim();
  if (kind === "mcp_http" && form.key) body.token = form.key;
  const label = form.label.trim();
  const outputDir = form.outputDir.trim();
  if (label) body.label = label;
  if (outputDir) body.output_dir = outputDir;
  body.offered = form.offered;
  return body;
}

const readyToAdd = (kind: ProcessKind, form: AppForm) => (kind === "mcp_stdio" ? argvOf(form.command).length > 0 : form.address.trim().length > 0);

export function OfferedApps() {
  const r = useDeviceApps();
  useEffect(() => {
    if (r.state === "idle") void useDeviceApps.getState().load();
  }, [r.state]);
  const apps = r.value ?? [];
  const full = apps.length >= DEVICE_APPS_MAX;
  return (
    <Section title={t("settings.devices.sec.apps")} hint={t("settings.devices.apps.hint")}>
      {r.value === null && r.state !== "error" ? (
        <p className="lm-st-hint" role="status">
          {t("settings.reading")}
        </p>
      ) : null}
      {r.state === "error" ? (
        <div className="lm-st-acts">
          <Refused reason={r.problem} />
          <button type="button" className="lm-btn lm-st-mini" onClick={() => void useDeviceApps.getState().load()}>
            {t("settings.devices.readAgain")}
          </button>
        </div>
      ) : null}
      {r.value !== null && apps.length === 0 ? <p className="lm-st-hint">{t("settings.devices.apps.none")}</p> : null}
      {apps.length ? (
        <ul className="lm-st-list">
          {apps.map((a) => (
            <OfferedRow key={a.app_id} app={a} />
          ))}
        </ul>
      ) : null}
      {r.value !== null ? full ? <p className="lm-st-hint">{t("settings.devices.apps.full", { n: DEVICE_APPS_MAX })}</p> : <NewApp /> : null}
    </Section>
  );
}

/** One app in the list, changed in place: the answer replaces it. */
function replace(next: App) {
  const list = useDeviceApps.getState().value ?? [];
  useDeviceApps.getState().put(list.map((a) => (a.app_id === next.app_id ? next : a)));
}

function OfferedRow({ app }: { app: App }) {
  const writes = useWrites();
  const [asking, setAsking] = useState(false);
  const [tools, setTools] = useState(false);
  const offered = app.offered === true;
  const [word, tone] = STATUS[app.status];
  const change = (key: string, body: AppPatch) =>
    writes.run(key, async () => {
      replace(await api.patchDeviceApp(app.app_id, body));
      return true;
    });
  return (
    <li className="lm-st-item lm-dv-app" data-role="device-app" data-offered={offered ? "yes" : "no"}>
      <span className="lm-st-item__words">
        <b>
          {app.label}
          <Chip words={t(word)} tone={tone} />
        </b>
        <small>{t(KIND_WORD[app.kind])}</small>
        {app.reason ? <small dir={wordsDir(app.reason)}>{app.reason}</small> : null}
      </span>
      <span className="lm-st-item__acts">
        <button
          type="button"
          className="lm-btn lm-st-mini"
          disabled={writes.busy === "check"}
          onClick={() =>
            void writes.run("check", async () => {
              replace(await api.probeDeviceApp(app.app_id));
            })
          }
        >
          {writes.busy === "check" ? t("settings.devices.apps.checking") : t("settings.devices.apps.check")}
        </button>
        <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
          {t("settings.devices.apps.remove")}
        </button>
      </span>
      <div className="lm-st-item__more">
        <Switch
          on={offered}
          label={t("settings.devices.apps.offer", { name: app.label })}
          hint={offered ? t("settings.devices.apps.offered") : t("settings.devices.apps.kept")}
          busy={writes.busy === "offer"}
          onChange={(on) => void change("offer", { offered: on })}
        />
        <Refused reason={writes.refused.offer} />
        <OutputFolder app={app} busy={writes.busy === "folder"} refused={writes.refused.folder} save={(dir) => change("folder", { output_dir: dir }).then((ok) => ok === true)} />
        <div className="lm-st-acts">
          <button type="button" className="lm-btn lm-st-mini" aria-expanded={tools} onClick={() => setTools(!tools)}>
            {t("settings.devices.apps.tools", { n: app.tools.length })}
          </button>
        </div>
        {tools ? (
          app.tools.length ? (
            <dl className="lm-st-facts">
              {app.tools.map((tool) => (
                <ToolRow key={tool.name} name={tool.name} description={tool.description} gated={tool.access === "gated"} />
              ))}
            </dl>
          ) : (
            <p className="lm-st-hint">{t("settings.devices.apps.noTools")}</p>
          )
        ) : null}
        <Refused reason={writes.refused.check} />
        {asking ? (
          <div role="group" aria-label={t("settings.devices.apps.removeAsk", { name: app.label })}>
            <p className="lm-st-hint">{t("settings.devices.apps.removeWhy", { name: app.label })}</p>
            <div className="lm-st-acts">
              <button
                type="button"
                className="lm-btn lm-st-mini"
                data-danger=""
                disabled={writes.busy === "remove"}
                onClick={() =>
                  void writes.run("remove", async () => {
                    await api.removeDeviceApp(app.app_id);
                    setAsking(false);
                    await useDeviceApps.getState().load();
                  })
                }
              >
                {t("settings.devices.apps.removeYes")}
              </button>
              <button type="button" className="lm-btn lm-st-mini" onClick={() => setAsking(false)}>
                {t("settings.devices.apps.keep")}
              </button>
            </div>
            <Refused reason={writes.refused.remove} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

function ToolRow({ name, description, gated }: { name: string; description: string; gated: boolean }) {
  return (
    <>
      <dt className="lm-st-mono">{name}</dt>
      <dd>
        {description}
        <span className="lm-dv-sub">{gated ? t("settings.devices.apps.gated") : t("settings.devices.apps.auto")}</span>
      </dd>
    </>
  );
}

/** The one folder files may be brought from: shown, and changed in place (empty clears it). */
function OutputFolder({ app, busy, refused, save }: { app: App; busy: boolean; refused?: string; save: (dir: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  if (!editing) {
    return (
      <div className="lm-st-acts" data-role="output-folder">
        <span className="lm-st-hint">
          {app.output_dir ? (
            <>
              {t("settings.devices.apps.files")} <span className="lm-st-mono">{app.output_dir}</span>
            </>
          ) : (
            t("settings.devices.apps.noFolder")
          )}
        </span>
        <button
          type="button"
          className="lm-btn lm-st-mini"
          aria-label={t("settings.devices.apps.changeFolderOf", { name: app.label })}
          disabled={busy}
          onClick={() => {
            setValue(app.output_dir ?? "");
            setEditing(true);
          }}
        >
          {t("settings.devices.apps.changeFolder")}
        </button>
      </div>
    );
  }
  return (
    <form
      className="lm-st-sec"
      aria-label={t("settings.devices.apps.folderOf", { name: app.label })}
      onSubmit={(e) => {
        e.preventDefault();
        void save(value.trim()).then((ok) => ok && setEditing(false));
      }}
    >
      <Field label={t("settings.devices.apps.folder")} hint={t("settings.devices.apps.folder.hint")}>
        {(p) => <input {...p} className="lm-st-input" data-mono="" value={value} disabled={busy} onChange={(e) => setValue(e.target.value)} />}
      </Field>
      <div className="lm-st-acts">
        <button type="submit" className="lm-btn lm-st-mini" disabled={busy}>
          {busy ? t("settings.saving") : t("settings.devices.apps.saveFolder")}
        </button>
        <button type="button" className="lm-btn lm-st-mini" disabled={busy} onClick={() => setEditing(false)}>
          {t("settings.cancel")}
        </button>
      </div>
      <Refused reason={refused} />
    </form>
  );
}

/** Adding one: its kind first, then what that kind needs. Looked at once, right after it is added. */
function NewApp() {
  const writes = useWrites();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ProcessKind | undefined>(undefined);
  const [form, setForm] = useState<AppForm>(EMPTY_FORM);
  const set = <K extends keyof AppForm>(k: K, v: AppForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const close = () => {
    setOpen(false);
    setKind(undefined);
    setForm(EMPTY_FORM);
  };
  if (!open) {
    return (
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" onClick={() => setOpen(true)}>
          {t("settings.devices.apps.add")}
        </button>
      </div>
    );
  }
  const add = () =>
    void writes.run("add", async () => {
      if (!kind) return;
      const added = await api.addDeviceApp(bodyOf(kind, form));
      // The key is sealed now; it leaves this form at once.
      setForm(EMPTY_FORM);
      // A look that fails is said on the row (its status and reason), not as a refused add.
      await api.probeDeviceApp(added.app_id).catch(() => undefined);
      await useDeviceApps.getState().load();
      close();
    });
  return (
    <form
      className="lm-st-sec lm-dv-newapp"
      aria-label={t("settings.devices.apps.add")}
      onSubmit={(e) => {
        e.preventDefault();
        if (kind && readyToAdd(kind, form)) add();
      }}
    >
      <Options
        label={t("settings.devices.apps.kind")}
        value={kind}
        cols={2}
        options={KINDS.map((k) => ({ value: k, label: t(KIND_WORD[k]), hint: t(KIND_HINT[k]) }))}
        onChoose={setKind}
      />
      {kind === "mcp_http" ? (
        <>
          <Field label={t("settings.devices.apps.address")} hint={t("settings.devices.apps.address.hint")}>
            {(p) => <input {...p} className="lm-st-input" data-mono="" spellCheck={false} value={form.address} onChange={(e) => set("address", e.target.value)} />}
          </Field>
          <Field label={t("settings.devices.apps.key")} hint={t("settings.devices.apps.key.hint")}>
            {(p) => <input {...p} className="lm-st-input" data-mono="" type="password" autoComplete="off" spellCheck={false} value={form.key} onChange={(e) => set("key", e.target.value)} />}
          </Field>
        </>
      ) : null}
      {kind === "mcp_stdio" ? (
        <Field label={t("settings.devices.apps.command")} hint={t("settings.devices.apps.command.hint")}>
          {(p) => <textarea {...p} className="lm-st-input lm-dv-textarea" data-mono="" spellCheck={false} rows={3} value={form.command} onChange={(e) => set("command", e.target.value)} />}
        </Field>
      ) : null}
      {kind ? (
        <>
          <Field label={t("settings.devices.apps.label")}>
            {(p) => <input {...p} className="lm-st-input" value={form.label} onChange={(e) => set("label", e.target.value)} />}
          </Field>
          <Field label={t("settings.devices.apps.outputOpt")} hint={t("settings.devices.apps.folder.hint")}>
            {(p) => <input {...p} className="lm-st-input" data-mono="" value={form.outputDir} onChange={(e) => set("outputDir", e.target.value)} />}
          </Field>
          <Switch on={form.offered} label={t("settings.devices.apps.offerNew")} hint={t("settings.devices.apps.offerNew.hint")} onChange={(on) => set("offered", on)} />
        </>
      ) : null}
      <div className="lm-st-acts">
        <button type="submit" className="lm-btn lm-st-mini" data-primary="" disabled={!kind || !readyToAdd(kind, form) || writes.busy === "add"}>
          {writes.busy === "add" ? t("settings.devices.apps.adding") : t("settings.devices.apps.addThis")}
        </button>
        <button type="button" className="lm-btn lm-st-mini" onClick={close}>
          {t("settings.cancel")}
        </button>
      </div>
      <Refused reason={writes.refused.add} />
    </form>
  );
}
