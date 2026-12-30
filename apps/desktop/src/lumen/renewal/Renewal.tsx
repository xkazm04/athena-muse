// Settings · Version · Athena renews herself (ADR 0212): what a yes means and the address it is for, given by a hold;
// then how it stands, what is new, a look now, and the way to end it with one press.

import { useState } from "react";
import type { RenewalState, RenewalView } from "../../lib/contract";
import { wordsDir, t } from "../locale/t";
import { useStay } from "../both/read";
import { stamp } from "../places/load";
import { Refused } from "../settings/parts";
import { reasonOf } from "../settings/reads";
import { HoldButton } from "../shell/parts";
import { readRenewal, sayRenewal, useRenewal } from "./read";
import { nowWords, startsAlone, whyWords } from "./words";
import "./renewal.css";

/** Where a look would change nothing: she is at work on a newer one already, or cannot be renewed. */
const NO_LOOK: ReadonlySet<RenewalState> = new Set(["off", "cannot", "trying", "waiting", "switching"]);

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
  const say = async (body: Parameters<typeof sayRenewal>[0]) => {
    setBusy(true);
    setRefused("");
    try {
      await sayRenewal(body);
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
      {view.on || now || why ? (
        <div role="status" className="rn-now">
          {now ? <p>{now}</p> : null}
          {why ? <p dir={wordsDir(why)}>{why}</p> : null}
        </div>
      ) : null}
      {view.on ? null : view.state === "cannot" ? null : <Offer view={view} busy={busy} say={say} />}
      <Versions view={view} />
      {view.on ? (
        <>
          {view.origin ? <p className="lm-st-hint">{t("renewal.from", { origin: view.origin })}</p> : null}
          {startsAlone(view) ? <p className="lm-st-hint">{t("renewal.starts")}</p> : null}
          <div className="lm-st-acts">
            {NO_LOOK.has(view.state) ? null : (
              <button type="button" className="lm-btn" disabled={busy} onClick={() => void say({ now: true })}>
                {t("renewal.now")}
              </button>
            )}
            <button type="button" className="lm-btn" disabled={busy} onClick={() => void say({ on: false })}>
              {t("renewal.stop")}
            </button>
          </div>
        </>
      ) : null}
      <Refused reason={refused} />
    </div>
  );
}

function Offer({ view, busy, say }: { view: RenewalView; busy: boolean; say: (body: { on: true; origin: string }) => Promise<void> }) {
  const { origin } = view;
  return (
    <>
      <ul className="rn-means">
        <li>{t("renewal.off.look")}</li>
        <li>{t("renewal.off.try")}</li>
        <li>{t("renewal.off.wait")}</li>
        <li>{t("renewal.off.back")}</li>
        <li>{t("renewal.off.starts")}</li>
      </ul>
      {origin ? (
        <>
          <p>
            {t("renewal.off.lets")}{" "}
            <bdi dir="ltr" className="rn-origin">
              {origin}
            </bdi>
          </p>
          <div className="lm-st-acts">
            {/* another address while it is held is another question: the hold begins again */}
            <HoldButton key={origin} disabled={busy} onDone={() => say({ on: true, origin })}>
              {t("renewal.hold")}
            </HoldButton>
          </div>
        </>
      ) : (
        <p>{t("renewal.off.noOrigin")}</p>
      )}
    </>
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
