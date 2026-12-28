// The Windows Task Scheduler entry that starts Athena for schedules and night work after she was quit
// (LIFECYCLE.md, 5): offered when the first is set, made only on a yes, and said as it stands afterwards.

import { said } from "../locale/said";
import { t } from "../locale/t";
import { Refusal } from "../places/parts";
import { ClosingLine } from "./Closing";
import { Offer, useAnswer } from "./Offer";
import { useStanding } from "./state";

/** Asked once: shown while something is scheduled (a schedule on, or night work) and the person has not
 *  said. */
export function BackstopOffer() {
  const view = useStanding((s) => s.view);
  const answer = useStanding((s) => s.answer);
  if (!view || (!view.active && !view.night) || !view.backstop.available || view.backstop.answer) return null;
  return (
    <Offer
      label={t("standing.offer.label")}
      words={[t("standing.tray"), t("standing.offer")]}
      yes={t("standing.offer.yes")}
      no={t("standing.offer.no")}
      problem={t("standing.backstop.problem")}
      answer={answer}
    />
  );
}

/** Where it stands, on the page: the tray sentence, the entry, and changing one's mind. */
export function BackstopLine() {
  const view = useStanding((s) => s.view);
  const { busy, refusal, give } = useAnswer(
    useStanding((s) => s.answer),
    t("standing.backstop.problem"),
  );
  const backstop = view?.backstop;
  const problem = backstop?.problem ? said(backstop.problem, backstop.problem_code) : "";
  return (
    <div className="lm-pl-stack">
      <ClosingLine />
      {backstop?.available && backstop.answer ? (
        <div className="lm-sd-backstop">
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
