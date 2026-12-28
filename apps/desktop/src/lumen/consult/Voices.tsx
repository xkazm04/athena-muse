// What came back from the others (ADR NEXT-co): a ring on each answer somebody chose, one line under the question that
// code wrote, and the reasons behind it. The rings are all alike and cool: that two stand on an answer is not
// Athena's advice, which alone wears the accent. Nothing here answers the question.

import { useEffect, useRef } from "react";
import type { ConsultSaid, KeyProvider } from "../../lib/contract";
import { said as phrased } from "../locale/said";
import { t } from "../locale/t";
import { Pop } from "../shell/Pop";
import { closePop, usePop } from "../shell/state";
import { askNow, cameOf, latest, light, openPanel, stopNow, useConsult } from "./store";
import { aside, makerName, makerSign, namesOf, pickedBy, picksOf, pickWords, thinking, verdict } from "./words";

/** A maker's ring with its letter: open while it thinks, dashed when it gave no answer. */
const Sign = ({ maker, state, same }: { maker: KeyProvider; state: ConsultSaid["state"]; same?: boolean }) => (
  <span className="lm-cs-ring" data-s={state} data-same={same ? "" : undefined} aria-hidden="true">
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10.5" pathLength="100" />
    </svg>
    <b>{makerSign(maker)}</b>
  </span>
);

const Ring = ({ s }: { s: ConsultSaid }) => <Sign maker={s.seat.maker} state={s.state} same={s.seat.same} />;

/** On an answer: who chose it. */
export function PickedBy({ option }: { option: string }) {
  const c = useConsult(latest);
  const by = pickedBy(c, option);
  const ref = useRef<HTMLSpanElement>(null);
  const open = usePop((s) => s.open === "consult");
  const lit = useConsult((s) => !!s.lit?.maker && by.some((x) => x.seat.maker === s.lit!.maker));
  // the answer is its question's own to draw, so it is listened to from here
  const listens = open && by.length > 0;
  useEffect(() => {
    const answer = ref.current?.closest("button") ?? ref.current?.parentElement;
    if (!listens || !answer) return;
    const on = () => light({ option });
    const out = () => light(null);
    const all = [["mouseenter", on], ["focus", on], ["mouseleave", out], ["blur", out]] as const;
    for (const [name, f] of all) answer.addEventListener(name, f);
    return () => {
      for (const [name, f] of all) answer.removeEventListener(name, f);
      out();
    };
  }, [listens, option]);
  if (!by.length) return null;
  const words = t("consult.picked", { names: namesOf(by.map((s) => s.seat.maker)) });
  return (
    <span ref={ref} className="lm-cs-picks" data-lit={open && lit ? "" : undefined} role="img" aria-label={words} title={words}>
      {by.map((s) => (
        <Ring key={s.seat.maker} s={s} />
      ))}
    </span>
  );
}

/** Over the person's own words while they are still another maker's. */
export function Proposed({ id, from }: { id: string; from: KeyProvider }) {
  return (
    <p id={id} className="lm-cs-proposed">
      <Sign maker={from} state="said" />
      {t("consult.proposed", { name: makerName(from) })}
    </p>
  );
}

/** The line under the question. Its result is said to a screen reader once, when the last one is done. */
export function Verdict() {
  const c = useConsult(latest);
  const problem = useConsult((s) => s.problem);
  const busy = useConsult((s) => s.busy);
  const asking = c?.state === "asking";
  const lines = c && !asking ? verdict(c) : [];
  const quiet = c && !asking ? aside(c) : "";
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
        {quiet ? <small> {quiet}</small> : null}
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
export function Reasons({ onTake }: { onTake?: (text: string, from: KeyProvider) => void }) {
  const lit = useConsult((s) => s.lit?.option);
  const c = useConsult(latest);
  const busy = useConsult((s) => s.busy);
  const problem = useConsult((s) => s.problem);
  if (!c) return null;
  return (
    <Pop name="consult" label={t("consult.reasons")} aside={c.simulated ? <span className="lm-cs-tag">{t("consult.simulated")}</span> : null}>
      <ul className="lm-cs-said">
        {c.said.map((s) => (
          // one stop of the keyboard for each maker, so its answer can be lit without a pointer
          <li
            key={s.seat.maker}
            tabIndex={picksOf(s).length ? 0 : undefined}
            data-lit={lit && picksOf(s).includes(lit) ? "" : undefined}
            onMouseEnter={() => light({ maker: s.seat.maker })}
            onMouseLeave={() => light(null)}
            onFocus={() => light({ maker: s.seat.maker })}
            onBlur={() => light(null)}
          >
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
                          onTake(text, s.seat.maker);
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
