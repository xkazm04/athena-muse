// The Windows Task Scheduler entry that starts Athena for schedules and night work after she was quit
// (LIFECYCLE.md, 5): offered when the first is set, made only on a yes, and said as it stands afterwards.

import { useState } from "react";
import { reasonOf } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { Refusal } from "../places/parts";
import { useStanding } from "./state";
import "./standing.css";

/** The yes or no, under way or refused. */
function useAnswer() {
  const answer = useStanding((s) => s.answer);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const give = async (agree: boolean) => {
    setBusy(true);
    setRefusal("");
    try {
      await answer(agree);
    } catch (e) {
      setRefusal(reasonOf(e, t("standing.backstop.problem")));
    } finally {
      setBusy(false);
    }
  };
  return { busy, refusal, give };
}

/** Asked once: shown while something is scheduled (a schedule on, or night work) and the person has not
 *  said. */
export function BackstopOffer() {
  const view = useStanding((s) => s.view);
  const { busy, refusal, give } = useAnswer();
  if (!view || (!view.active && !view.night) || !view.backstop.available || view.backstop.answer) return null;
  return (
    <section className="lm-st-offer" aria-label={t("standing.offer.label")}>
      <div className="lm-st-offer__words">
        <p>{t("standing.tray")}</p>
        <p>{t("standing.offer")}</p>
        <Refusal text={refusal} />
      </div>
      <div className="lm-st-offer__acts">
        <button type="button" className="lm-btn" data-primary="" disabled={busy} onClick={() => void give(true)}>
          {t("standing.offer.yes")}
        </button>
        <button type="button" className="lm-btn" disabled={busy} onClick={() => void give(false)}>
          {t("standing.offer.no")}
        </button>
      </div>
    </section>
  );
}

/** Where it stands, on the page: the tray sentence, the entry, and changing one's mind. */
export function BackstopLine() {
  const view = useStanding((s) => s.view);
  const { busy, refusal, give } = useAnswer();
  const backstop = view?.backstop;
  const problem = backstop?.problem ? said(backstop.problem, backstop.problem_code) : "";
  return (
    <div className="lm-pl-stack">
      <p className="lm-pl-meta">{t("standing.tray")}</p>
      {backstop?.available && backstop.answer ? (
        <div className="lm-st-backstop">
          <p className="lm-pl-meta">
            {backstop.answer === "no"
              ? t("standing.backstop.off")
              : backstop.registered
                ? t("standing.backstop.on")
                : t("standing.backstop.pending")}
          </p>
          <button type="button" className="lm-btn" disabled={busy} onClick={() => void give(backstop.answer === "no")}>
            {backstop.answer === "no" ? t("standing.backstop.add") : t("standing.backstop.remove")}
          </button>
        </div>
      ) : null}
      <Refusal text={refusal || problem} />
    </div>
  );
}
