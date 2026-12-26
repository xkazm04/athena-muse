// The computer kept awake while she works (ADR 0103): asked once, before the first night's work, said as it
// stands afterwards, and a word before bed while it runs on battery, where it goes to sleep all the same.

import { useEffect } from "react";
import type { StandingView } from "../../lib/contract";
import { useAppEvents } from "../../ui";
import { t } from "../locale/t";
import { Refusal } from "../places/parts";
import { BackstopOffer } from "./Backstop";
import { Offer, useAnswer } from "./Offer";
import { useStanding } from "./state";

/** How often the mains are looked at again while a night waits for them. */
const PLUG_EVERY_MS = 5000;

const asks = (view: StandingView) => view.night > 0 && view.awake.available && !view.awake.answer;

/** What is asked before a night's work, one question at a time: the computer awake, then the entry that
 *  starts her after she was quit. It stands on the project's page as long as that is open, so it is what
 *  hears that something changed: the computer held or let go, the plug, an answer given in a chat. */
export function NightOffers() {
  const view = useStanding((s) => s.view);
  const answer = useStanding((s) => s.answerAwake);
  const load = useStanding((s) => s.load);
  useAppEvents((e) => {
    if (e.type === "standing_changed") void load();
  });
  if (!view || !asks(view)) return <BackstopOffer />;
  return (
    <Offer
      label={t("standing.awake.label")}
      words={[t("standing.awake.offer"), t("standing.awake.how")]}
      yes={t("standing.awake.yes")}
      no={t("standing.awake.no")}
      problem={t("standing.awake.problem")}
      answer={answer}
    />
  );
}

/** Where it stands, and changing one's mind; nothing before the question was answered. */
export function AwakeLine() {
  const awake = useStanding((s) => s.view?.awake);
  const { busy, refusal, give } = useAnswer(
    useStanding((s) => s.answerAwake),
    t("standing.awake.problem"),
  );
  if (!awake?.available || !awake.answer) return null;
  const on = awake.answer === "yes";
  return (
    <div className="lm-st-backstop">
      <p className="lm-pl-meta">
        {t(on ? "standing.awake.on" : "standing.awake.off")}
        {awake.held ? ` ${t("standing.awake.now")}` : null}
      </p>
      <button type="button" className="lm-btn" disabled={busy} onClick={() => void give(!on)}>
        {t(on ? "standing.awake.stop" : "standing.awake.start")}
      </button>
      <Refusal text={refusal} />
    </div>
  );
}

/** Whether a night she would keep the computer awake for waits for the mains: read again on coming back to
 *  the window, and every few seconds while it does, so plugging it in shows. */
export function useUnplugged(waits: boolean): boolean {
  const awake = useStanding((s) => s.view?.awake);
  const load = useStanding((s) => s.load);
  const unplugged = waits && !!awake?.available && awake.answer === "yes" && !awake.plugged;
  useEffect(() => {
    if (!waits) return;
    const look = () => {
      if (document.visibilityState !== "hidden") void load();
    };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    const timer = unplugged ? setInterval(look, PLUG_EVERY_MS) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
      clearInterval(timer);
    };
  }, [waits, unplugged, load]);
  return unplugged;
}
