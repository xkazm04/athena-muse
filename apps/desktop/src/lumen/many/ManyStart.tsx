// Where the person's projects lie (ADR 0189): the folder, typed or pasted, since the shell has no folder picker.
// On the projects page it leads to the list, and says so when there is one.

import { useState, type FormEvent } from "react";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { ago } from "../places/load";
import { Refusal } from "../places/parts";
import { lookOver, useMany, useManyRead } from "./data";
import { lastOf } from "./words";

export function FolderForm({ then, first = false }: { then?: () => void; first?: boolean }) {
  const refusal = useMany((s) => s.refusal);
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (!path.trim() || busy) return;
    setBusy(true);
    const begun = await lookOver(path.trim());
    setBusy(false);
    if (begun) then?.();
  };
  return (
    <form className="lm-mn-form" onSubmit={(e) => void go(e)}>
      <label className="lm-pl-label" htmlFor="lm-mn-folder">
        {t("many.start.label")}
      </label>
      <div className="lm-mn-field">
        <input id="lm-mn-folder" className="lm-pl-input" dir="ltr" value={path} maxLength={1000} autoComplete="off" spellCheck={false} disabled={busy} onChange={(e) => setPath(e.target.value)} />
        <button type="submit" className="lm-btn" data-primary={first ? "" : undefined} disabled={busy || !path.trim()}>
          {busy ? t("many.start.going") : t("many.start.go")}
        </button>
      </div>
      <Refusal text={refusal} />
      <p className="lm-pl-meta">{t("many.start.promise")}</p>
    </form>
  );
}

/** The panel on the projects page. */
export function ManyStart() {
  const navigate = useMain((s) => s.navigate);
  const { many } = useManyRead();
  const open = () => navigate({ view: "many" });
  if (many && many.state !== "none")
    return (
      <div className="lm-pl-stack">
        <p className="lm-pl-line">
          {many.state === "ready"
            ? t("many.start.kept", { n: many.projects.length, folder: lastOf(many.folder ?? ""), when: ago(many.at) })
            : t("many.looking.title")}
        </p>
        <div className="lm-pl-actions">
          <button type="button" className="lm-btn" onClick={open}>
            {t("many.start.open")}
          </button>
        </div>
      </div>
    );
  return (
    <div className="lm-pl-stack">
      <p className="lm-pl-line">{t("many.start.line")}</p>
      <FolderForm then={open} />
    </div>
  );
}
