// Settings · Version · Athena renews herself (ADR 0212, ADR 0230): how it stands, what is new and a look now. Nothing is
// switched here: a copy that runs from its source renews itself, and an installed one has no such part.

import { useState } from "react";
import type { RenewalState, RenewalView } from "../../lib/contract";
import { wordsDir, t } from "../locale/t";
import { useStay } from "../both/read";
import { stamp } from "../places/load";
import { Refused } from "../settings/parts";
import { reasonOf } from "../settings/reads";
import { readRenewal, sayRenewal, useRenewal } from "./read";
import { nowWords, startsAlone, whyWords } from "./words";
import "./renewal.css";

/** Where a look would change nothing: she is at work on a newer one already, or cannot be renewed. */
const NO_LOOK: ReadonlySet<RenewalState> = new Set(["cannot", "trying", "waiting", "switching"]);

export function Renewal() {
  const { value: view, problem } = useRenewal();
  const stay = useStay<HTMLDivElement>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  if (!view)
    return problem ? (
      <div role="alert" className="rn-box">
        <p dir={wordsDir(problem)}>{problem}</p>
        <div className="lm-st-acts">
          <button type="button" className="lm-btn" onClick={() => void readRenewal()}>
            {t("panel.retry")}
          </button>
        </div>
      </div>
    ) : (
      <p className="lm-st-hint">{t("renewal.reading")}</p>
    );
  const lookNow = async () => {
    setBusy(true);
    setRefused("");
    try {
      await sayRenewal({ now: true });
    } catch (e) {
      setRefused(reasonOf(e));
    } finally {
      setBusy(false);
    }
  };
  const why = whyWords(view);
  const now = nowWords(view);
  return (
    <div {...stay} className="rn-box">
      {now || why ? (
        <div role="status" className="rn-now">
          {now ? <p>{now}</p> : null}
          {why ? <p dir={wordsDir(why)}>{why}</p> : null}
        </div>
      ) : null}
      <Versions view={view} />
      {view.state === "cannot" ? null : (
        <>
          <p className="lm-st-hint">{t("renewal.how")}</p>
          {view.origin ? <p className="lm-st-hint">{t("renewal.from", { origin: view.origin })}</p> : null}
          {startsAlone(view) ? <p className="lm-st-hint">{t("renewal.starts")}</p> : null}
          {NO_LOOK.has(view.state) ? null : (
            <div className="lm-st-acts">
              <button type="button" className="lm-btn" disabled={busy} onClick={() => void lookNow()}>
                {t("renewal.now")}
              </button>
            </div>
          )}
        </>
      )}
      <Refused reason={refused} />
    </div>
  );
}

function Versions({ view: v }: { view: RenewalView }) {
  const what = v.what ?? [];
  const more = (v.commits ?? 0) - what.length;
  return (
    <>
      <p className="lm-st-hint">
        {[
          v.since ? t("renewal.runs.since", { version: v.version, when: stamp(v.since) }) : t("renewal.runs", { version: v.version }),
          v.was ? t("renewal.was", { version: v.was }) : "",
          v.looked ? t("renewal.looked", { when: stamp(v.looked) }) : "",
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
      {v.newer ? (
        <div className="rn-new">
          <p>{v.commits && what.length ? t("renewal.newer", { version: v.newer, n: v.commits }) : t("renewal.newer.some", { version: v.newer })}</p>
          {what.length ? (
            // others' words: text and nothing else, each in its own direction
            <ul aria-label={t("renewal.what")}>
              {what.map((title, i) => (
                <li key={i}>
                  <bdi>{title}</bdi>
                </li>
              ))}
            </ul>
          ) : null}
          {what.length && more > 0 ? <p className="lm-st-hint">{t("renewal.more", { n: more })}</p> : null}
        </div>
      ) : null}
    </>
  );
}
