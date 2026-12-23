// Discarding an unsigned build-up: a quiet offer that opens in place into the hold, with what goes said
// beside it, so what is rarely wanted takes no room until it is asked for. A growth keeps its project, and
// a folder's onboarding keeps the project and the folder.

import { useState } from "react";
import * as api from "../../lib/api";
import type { BuildUp } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { Hold, Refusal } from "../places/parts";
import { resetSession } from "./session";

export function DiscardOffer({ b, busy, onDone }: { b: BuildUp; busy: boolean; onDone: () => Promise<unknown> }) {
  const [asked, setAsked] = useState(false);
  return (
    <>
      <button type="button" className="lm-link lm-discard" aria-expanded={asked} disabled={busy} onClick={() => setAsked(!asked)}>
        {t(asked ? "journey.discard.keep" : "journey.discard.offer")}
      </button>
      {asked ? (
        <div className="jr-discard">
          <Hold label={t("journey.discard.hold")} disabled={busy} onDone={onDone} />
          <small>{t(b.adopts ? "journey.discard.adopt" : b.grows ? "journey.discard.grow" : "journey.discard.new")}</small>
        </div>
      ) : null}
    </>
  );
}

/** The offer on the build-up's own page. */
export function Discard({ b, onGone }: { b: BuildUp; onGone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const discard = async () => {
    setBusy(true);
    setRefusal("");
    try {
      await api.abandonBuildUp(b.id);
    } catch (e) {
      setRefusal(reasonOf(e, t("journey.discard.problem")));
      setBusy(false);
      return;
    }
    onGone();
    resetSession();
  };
  return (
    <>
      <DiscardOffer b={b} busy={busy} onDone={discard} />
      <Refusal text={refusal} />
    </>
  );
}
