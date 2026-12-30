// The other ways a project begins, as a view of its own over the first question: one that was begun and not finished, a
// folder that is there already, all the folders at once, or only a name.

import { useId, useState } from "react";
import { NAME_MAX } from "../../lib/contract";
import { isClosed, reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { ManyStart } from "../many/ManyStart";
import { AdoptStart } from "../openwork/onboard";
import { Refusal } from "../places/parts";
import { type Unfinished, UnfinishedRow } from "../places/unfinished";
import { useEscape } from "./here";

export function Others({ unfinished, onClose }: { unfinished: Unfinished; onClose: () => void }) {
  useEscape(onClose);
  const open = useMain((s) => s.spaces.filter((x) => !isClosed(x)).length);
  const max = useMain((s) => s.settings?.projects_max);
  const full = max !== undefined && open >= max;
  const { items, problem } = unfinished;
  return (
    <section className="lm-iv__told lm-iv__others" aria-label={t("interview.others.title")}>
      <header>
        <h1>{t("interview.others.title")}</h1>
        <button type="button" className="lm-iv__back" autoFocus onClick={onClose}>
          {t("interview.told.close")}
        </button>
      </header>
      {full ? <p role="status">{t("places.start.full", { n: max })}</p> : null}
      {items.length || problem ? (
        <section data-wide="">
          <h2>{t("places.unfinished")}</h2>
          {items.map((b) => (
            <UnfinishedRow key={b.id} b={b} list={unfinished} />
          ))}
          <Refusal text={problem} />
        </section>
      ) : null}
      <section aria-label={t("openwork.adopt.title")}>
        <h2>{t("openwork.adopt.title")}</h2>
        <AdoptStart full={full} />
      </section>
      <section aria-label={t("many.start.title")}>
        <h2>{t("many.start.title")}</h2>
        <ManyStart />
      </section>
      <section aria-label={t("interview.others.name")}>
        <h2>{t("interview.others.name")}</h2>
        <OnlyName full={full} />
      </section>
    </section>
  );
}

/** A name alone makes an empty project at once. */
function OnlyName({ full }: { full: boolean }) {
  const field = useId();
  const createSpace = useMain((s) => s.createSpace);
  const navigate = useMain((s) => s.navigate);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const make = async () => {
    const words = name.trim();
    if (!words || busy || full) return;
    setBusy(true);
    setRefusal("");
    try {
      navigate({ view: "project", id: (await createSpace(words)).id });
    } catch (e) {
      setRefusal(reasonOf(e, t("places.start.problem")));
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void make();
      }}
    >
      <label className="lm-pl-label" htmlFor={field}>
        {t("places.start.name")}
      </label>
      <div className="ow-form">
        <input id={field} className="lm-pl-input" value={name} maxLength={NAME_MAX} autoComplete="off" disabled={busy || full} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="lm-btn" disabled={busy || full || !name.trim()}>
          {busy ? t("places.start.making") : t("places.start.make")}
        </button>
      </div>
      <Refusal text={refusal} />
    </form>
  );
}
