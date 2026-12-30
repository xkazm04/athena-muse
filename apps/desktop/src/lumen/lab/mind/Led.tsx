// What stands under the map while she answers aloud or leads: where the map went, and her voice's own Stop. The map itself offers
// "Back". While the panel is small her answer stands above that line, so nothing is missing to who does not hear it.

import { useEffect, useRef } from "react";
import { t } from "../../locale/t";
import { ReadControls } from "../../voice/Mic";
import { useReading } from "../../voice/readout";
import { Said } from "../Foot";
import { useLab } from "../store";
import { useLead } from "./lead";
import { closeWords, endAnswer, lead, stopLeading, tour, useLeading } from "./leading";

/** Her answer to the person's words is read out and leads, once, until something else happens. */
export function useHerLead(): void {
  const told = useLab((s) => s.told);
  const saying = useLab((s) => s.saying);
  const spoke = useLab((s) => s.spoke);
  const led = useRef(new Set<string>());
  useEffect(() => {
    endAnswer();
    // what she says by herself, after a pick, comes later than the round of theirs
    const round = spoke ?? told?.round;
    if (saying || !round || led.current.has(round.id) || !(round.source === "words" || round === spoke)) return;
    led.current.add(round.id);
    lead(round);
  }, [told, spoke, saying]);
  useEffect(() => endAnswer, []);

  // the person's hand is on the map: she leads no more, also when she has nowhere further to go
  const leads = useLeading((s) => s.said !== null);
  useEffect(() => {
    if (!leads) return;
    const look = () => void setTimeout(() => useLead.getState().lead?.held() && stopLeading());
    const all = ["pointerdown", "pointerup", "wheel", "keydown"] as const;
    for (const k of all) window.addEventListener(k, look, { capture: true, passive: true });
    return () => {
      for (const k of all) window.removeEventListener(k, look, true);
    };
  }, [leads]);
}

/** Her answer in writing. The panel has it too, where it is open; the stage says it to a screen reader. */
export function HerWords() {
  const words = useLeading((s) => s.words);
  if (words === null) return null;
  return (
    <div className="lm-lab-her">
      <p dir="auto">{words}</p>
      <button type="button" aria-label={t("lab.map.close")} title={t("lab.map.close")} onClick={closeWords}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

/** Whether the line is hers now. */
export function useLeads(): boolean {
  const { said, seq } = useLeading();
  const live = useReading((s) => s.seq === seq && (s.phase === "making" || s.phase === "reading"));
  return said !== null || live;
}

/** Stop while she reads her answer out, and Read again after it. */
export function HerVoice() {
  const seq = useLeading((s) => s.seq);
  const again = () => {
    if (useLeading.getState().tours) return void tour();
    const { told, spoke } = useLab.getState();
    const round = spoke ?? told?.round;
    if (round) lead(round);
  };
  return seq !== null ? <ReadControls of={seq} again={again} /> : null;
}

export function Leading() {
  const said = useLeading((s) => s.said);
  return (
    <span className="lm-lab-note" data-leads="">
      {said !== null ? (
        <span role="status">
          <Said text={said} />
        </span>
      ) : (
        <Said text={t("voice.read.reading")} />
      )}
      <HerVoice />
    </span>
  );
}
