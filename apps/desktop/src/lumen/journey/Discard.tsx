// Discarding an unsigned build-up from its own page: a hold, with what goes said beside it. A growth
// keeps its project, and a folder's onboarding keeps the project and the folder.

import { useState } from "react";
import * as api from "../../lib/api";
import type { BuildUp } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { Hold, Refusal } from "../places/parts";
import { resetSession } from "./session";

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
    <div className="jr-discard">
      <Hold label={t("journey.discard.hold")} disabled={busy} onDone={discard} />
      <small>{t(b.adopts ? "journey.discard.adopt" : b.grows ? "journey.discard.grow" : "journey.discard.new")}</small>
      <Refusal text={refusal} />
    </div>
  );
}
