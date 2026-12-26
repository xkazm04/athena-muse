// A question about what keeps running that the person answers once: its words, a yes, a no, and the
// daemon's refusal. The Task Scheduler entry and keeping the computer awake are asked with it.

import { useState } from "react";
import { reasonOf } from "../../main/store";
import { Refusal } from "../places/parts";
import "./standing.css";

/** The yes or no, under way or refused; `problem` stands for a refusal without words. */
export function useAnswer(answer: (agree: boolean) => Promise<void>, problem: string) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const give = async (agree: boolean) => {
    setBusy(true);
    setRefusal("");
    try {
      await answer(agree);
    } catch (e) {
      setRefusal(reasonOf(e, problem));
    } finally {
      setBusy(false);
    }
  };
  return { busy, refusal, give };
}

export interface OfferProps {
  label: string;
  words: readonly string[];
  yes: string;
  no: string;
  problem: string;
  answer: (agree: boolean) => Promise<void>;
}

export function Offer({ label, words, yes, no, problem, answer }: OfferProps) {
  const { busy, refusal, give } = useAnswer(answer, problem);
  return (
    <section className="lm-st-offer" aria-label={label}>
      <div className="lm-st-offer__words">
        {words.map((w) => (
          <p key={w}>{w}</p>
        ))}
        <Refusal text={refusal} />
      </div>
      <div className="lm-st-offer__acts">
        <button type="button" className="lm-btn" data-primary="" disabled={busy} onClick={() => void give(true)}>
          {yes}
        </button>
        <button type="button" className="lm-btn" disabled={busy} onClick={() => void give(false)}>
          {no}
        </button>
      </div>
    </section>
  );
}
