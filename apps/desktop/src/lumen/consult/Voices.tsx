// What came back from the others (ADR NEXT-co): a ring on each answer somebody chose, one line under the question that
// code wrote, and the reasons behind it. The rings are all alike and cool: that two stand on an answer is not
// Athena's advice, which alone wears the accent. Nothing here answers the question.

import type { ConsultSaid } from "../../lib/contract";
import { said as phrased } from "../locale/said";
import { t } from "../locale/t";
import { Pop } from "../shell/Pop";
import { closePop } from "../shell/state";
import { askNow, cameOf, latest, openPanel, stopNow, useConsult } from "./store";
import { makerName, makerSign, namesOf, pickedBy, pickWords, thinking, verdict } from "./words";

/** A maker's ring with its letter: open while it thinks, dashed when it gave no answer. */
export function Ring({ s }: { s: ConsultSaid }) {
  return (
    <span className="lm-cs-ring" data-s={s.state} data-same={s.seat.same ? "" : undefined} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10.5" pathLength="100" />
      </svg>
      <b>{makerSign(s.seat.maker)}</b>
    </span>
  );
}

/** On an answer: who chose it. */
export function PickedBy({ option }: { option: string }) {
  const c = useConsult(latest);
  const by = pickedBy(c, option);
  if (!by.length) return null;
  const words = t("consult.picked", { names: namesOf(by.map((s) => s.seat.maker)) });
  return (
    <span className="lm-cs-picks" role="img" aria-label={words} title={words}>
      {by.map((s) => (
        <Ring key={s.seat.maker} s={s} />
      ))}
    </span>
  );
}

/** The line under the question. Its result is said to a screen reader once, when the last one is done. */
export function Verdict() {
  const c = useConsult(latest);
  const problem = useConsult((s) => s.problem);
  const busy = useConsult((s) => s.busy);
  const asking = c?.state === "asking";
  const lines = c && !asking ? verdict(c) : [];
  return (
    <div className="lm-cs-line" data-empty={c || problem ? undefined : ""}>
      {c ? (
        <span className="lm-cs-rings">
          {c.said.map((s) => (
            <Ring key={s.seat.maker} s={s} />
          ))}
        </span>
      ) : null}
      {asking ? <p>{thinking(c)}</p> : null}
      <p role="status" dir="auto">
        {c?.simulated && lines.length ? <em>{t("consult.simulated")}</em> : null}
        {lines.length ? lines.join(" ") : problem && !c ? t("consult.failed", { reason: problem }) : ""}
      </p>
      {asking ? (
        <button type="button" className="lm-link" disabled={busy} onClick={() => void stopNow()}>
          {t("consult.stop")}
        </button>
      ) : c ? (
        <button type="button" className="lm-link" onClick={() => openPanel("said")}>
          {t("consult.why")}
        </button>
      ) : null}
    </div>
  );
}

/** Per maker: what it chose and why, what to watch out for, and an answer of its own when it has one. */
export function Reasons({ onTake }: { onTake?: (text: string) => void }) {
  const c = useConsult(latest);
  const busy = useConsult((s) => s.busy);
  const problem = useConsult((s) => s.problem);
  if (!c) return null;
  return (
    <Pop name="consult" label={t("consult.reasons")} aside={c.simulated ? <span className="lm-cs-tag">{t("consult.simulated")}</span> : null}>
      <ul className="lm-cs-said">
        {c.said.map((s) => (
          <li key={s.seat.maker}>
            <Ring s={s} />
            <div>
              <b>{makerName(s.seat.maker)}</b> <bdi className="lm-cs-model">{s.seat.model}</bdi>
              <p className="lm-cs-pick" dir="auto">
                {s.state === "said" ? t("consult.chose", { pick: pickWords(c, s) }) : t(s.state === "asked" ? "consult.asked" : s.state === "stopped" ? "consult.notAsked" : "consult.noAnswer")}
              </p>
              {s.because ? <p dir="auto">{s.because}</p> : null}
              {s.warns ? <p dir="auto">{t("consult.warns", { text: s.warns })}</p> : null}
              {s.why_code ? <p>{phrased("", s.why_code)}</p> : null}
              {s.new_option ? (
                <>
                  <p dir="auto">{t("consult.better", { text: s.new_option })}</p>
                  {s.came_of_it ? <small>{t(s.came_of_it === "taken" ? "consult.taken" : "consult.left")}</small> : null}
                  {onTake && s.came_of_it !== "taken" ? (
                    <div className="lm-cs-acts">
                      <button
                        type="button"
                        className="lm-btn"
                        disabled={busy}
                        onClick={() => {
                          const text = s.new_option!;
                          closePop();
                          onTake(text);
                          void cameOf(c, s.seat.engine, true);
                        }}
                      >
                        {t("consult.take")}
                      </button>
                      {s.came_of_it ? null : (
                        <button type="button" className="lm-link" disabled={busy} onClick={() => void cameOf(c, s.seat.engine, false)}>
                          {t("consult.leave")}
                        </button>
                      )}
                    </div>
                  ) : null}
                </>
              ) : null}
              {s.seat.same ? <small>{t("consult.sameMaker")}</small> : null}
            </div>
          </li>
        ))}
      </ul>
      <details className="lm-cs-sent">
        <summary>{t("consult.sent")}</summary>
        <pre dir="auto" tabIndex={0}>
          {c.sent}
        </pre>
      </details>
      {problem ? (
        <p className="lm-cs-p" role="alert">
          {t("consult.failed", { reason: problem })}
        </p>
      ) : null}
      <div className="lm-cs-foot">
        <button type="button" className="lm-link" onClick={() => openPanel("who")}>
          {t("consult.who")}
        </button>
        {c.state === "asking" ? (
          <button type="button" className="lm-btn" disabled={busy} onClick={() => void stopNow()}>
            {t("consult.stop")}
          </button>
        ) : (
          <button type="button" className="lm-btn" disabled={busy} onClick={() => void askNow()}>
            {t("consult.again")}
          </button>
        )}
      </div>
    </Pop>
  );
}
