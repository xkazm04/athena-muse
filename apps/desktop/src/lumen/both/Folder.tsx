// A project that has a folder on another computer and none on this one yet: where it is here, chosen, typed
// or pasted by the person.

import { useState, type FormEvent } from "react";
import * as api from "../../lib/api";
import type { BothView } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { ChooseFolder } from "../openwork/choose";
import { Refusal } from "../places/parts";
import { having } from "./read";
import "./both.css";

export function FolderHere({ view, onDone }: { view: BothView; onDone: (view: BothView) => void }) {
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const there = having(view);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!path.trim() || busy) return;
    setBusy(true);
    setRefused("");
    api
      .nameBothFolder(view.space_id, path.trim())
      .then(onDone, (e: unknown) => setRefused(reasonOf(e, t("both.refused"))))
      .finally(() => setBusy(false));
  };
  return (
    <form className="bo-folder" onSubmit={submit}>
      <p>{there.length === 1 ? t("both.folder", { name: there[0]!.name }) : t("both.folder.several")}</p>
      <div className="ow-form">
        <input className="lm-pl-input" dir="ltr" aria-label={t("both.offer.folder.path")} placeholder={t("both.offer.folder.path")} value={path} onChange={(e) => setPath(e.target.value)} />
        <ChooseFolder ask={t("both.offer.folder")} disabled={busy} onPick={setPath} />
      </div>
      <Refusal text={refused} />
      <button type="submit" className="lm-btn" disabled={busy || !path.trim()}>
        {t("both.folder.name")}
      </button>
    </form>
  );
}
