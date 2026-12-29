// Where the person's projects lie (ADR 0189): one question, one large place where the folder is let go of or
// chosen, the folder their other projects lie in as a start of one press, and a field for whoever likes to type.

import { useEffect, useState, type FormEvent } from "react";
import { droppedFolder, isTauri, pickFolder, takesDrops } from "../../lib/windows";
import { t } from "../locale/t";
import { Refusal } from "../places/parts";
import { reasonOf } from "../../main/store";
import { change, lookOver, useMany } from "./data";
import * as icons from "./icons";
import { lastOf } from "./words";

export function First({ near, away, reason, then }: { near?: string; away?: boolean; reason?: string; then: () => void }) {
  const refusal = useMany((s) => s.refusal);
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState("");

  /** Looks over the folder that `ask` names; nothing happens when the person chose none. */
  const go = async (ask: () => Promise<string | null>, none = "") => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const folder = await ask();
      if (!folder) setProblem(none);
      else if (await lookOver(folder)) return then();
    } catch (e) {
      setProblem(reasonOf(e, t("many.start.problem")));
    } finally {
      setBusy(false);
    }
  };

  const drops = takesDrops();
  useEffect(() => {
    if (!drops) return;
    let left: ReturnType<typeof setTimeout> | undefined;
    // before the window's own handler, which takes files into the project on the stage
    const drag = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setOver(true);
      clearTimeout(left); // it is said again several times a second while something is held over the window
      left = setTimeout(() => setOver(false), 400);
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      const files = e.dataTransfer.files;
      void go(() => droppedFolder(files), t("many.first.nofolder"));
    };
    const all = [["dragenter", drag], ["dragover", drag], ["drop", drop]] as const;
    for (const [name, fn] of all) window.addEventListener(name, fn, true);
    return () => {
      clearTimeout(left);
      for (const [name, fn] of all) window.removeEventListener(name, fn, true);
    };
  }); // each time: what is dropped is looked over as the page stands now

  const typed = (e: FormEvent) => {
    e.preventDefault();
    if (path.trim()) void go(() => Promise.resolve(path.trim()));
  };
  const said = problem || refusal || reason;
  return (
    <div className="lm-mn-first">
      <p className="lm-pl-line">{t("many.first.line")}</p>
      {isTauri() ? (
        <button type="button" className="lm-mn-place" data-over={over ? "" : undefined} disabled={busy} onClick={() => void go(() => pickFolder(t("many.first.ask")))}>
          {icons.folder}
          <b>{t(over ? "many.first.letgo" : "many.first.choose")}</b>
          {drops ? <span>{t("many.first.drop")}</span> : null}
        </button>
      ) : null}
      {near ? (
        <p className="lm-mn-near">
          <span>{t("many.first.near")}</span>
          <button type="button" className="lm-btn" title={near} disabled={busy} onClick={() => void go(() => Promise.resolve(near))}>
            {t("many.first.near.go", { folder: lastOf(near) })}
          </button>
        </p>
      ) : null}
      <form className="lm-mn-form" onSubmit={typed}>
        <label className="lm-pl-label" htmlFor="lm-mn-folder">
          {t(isTauri() ? "many.start.label.or" : "many.start.label")}
        </label>
        <div className="lm-mn-field">
          <input id="lm-mn-folder" className="lm-pl-input" dir="ltr" value={path} maxLength={1000} autoComplete="off" spellCheck={false} disabled={busy} onChange={(e) => setPath(e.target.value)} />
          <button type="submit" className="lm-btn" disabled={busy || !path.trim()}>
            {busy ? t("many.start.going") : t("many.start.go")}
          </button>
        </div>
      </form>
      {said ? <Refusal text={said} /> : null}
      <p className="lm-pl-meta">{t("many.start.promise")}</p>
      {away ? (
        <p className="lm-mn-away" role="status">
          {t("many.forgotten")}{" "}
          <button type="button" className="lm-link" onClick={() => void change({ act: "back" })}>
            {t("many.undo")}
          </button>
        </p>
      ) : null}
    </div>
  );
}
