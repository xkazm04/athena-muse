// One notice, the same over the page and in the bar's list: a mark for its kind, its words with at most two ways on, or
// what is asked with its answers, and a cross. What waits for an answer has no cross in the list: it goes when it is answered.

import { useId, useRef, useState } from "react";
import { refusal } from "../locale/said";
import { t, wordsDir } from "../locale/t";
import { Icon, useCutTip } from "../shell/parts";
import { dismiss, take, type NoticeAct, type Row } from "./store";

export function NoticeCard({ row: { notice }, at, listed, onActed }: { row: Row; /** Its place, for an answer (`AnswerProps`). */ at: string; /** What waits for an answer has no cross here. */ listed?: boolean; /** One of its ways was taken. */ onActed?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const id = useId();
  const box = useRef<HTMLParagraphElement>(null);
  const words = notice.words();
  const detail = notice.detail?.();
  // only what needs the person calls in full colour
  const calls = notice.kind === "asks" || notice.kind === "trouble";
  useCutTip(box, words);
  const { Answer } = notice;
  const press = async (act: NoticeAct) => {
    setBusy(true);
    setWhy("");
    try {
      await take(notice.id, act);
      onActed?.();
    } catch (e) {
      setWhy(refusal(e, t("locale.problem")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="lm-nt" data-kind={notice.kind} data-notice={notice.id} data-answers={Answer ? "" : undefined}>
      <i className="lm-nt__mark" aria-hidden="true" />
      {Answer ? (
        <div className="lm-nt__says" role="group" aria-label={words}>
          <Answer at={at} />
        </div>
      ) : (
        <div className="lm-nt__says">
          <p ref={box} id={id} className="lm-nt__words" dir={wordsDir(words)}>
            {words}
          </p>
          {detail ? <p className="lm-nt__detail">{detail}</p> : null}
          {why ? (
            <p className="lm-nt__why" role="alert">
              {why}
            </p>
          ) : null}
          {notice.acts ? (
            <div className="lm-nt__acts">
              {notice.acts.map((act, i) => (
                <button key={i} type="button" className="lm-btn" data-primary={!i && calls ? "" : undefined} aria-describedby={id} disabled={busy} onClick={() => void press(act)}>
                  {act.label()}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}
      {listed && notice.keeps ? null : (
        <button type="button" className="lm-x" aria-label={t(notice.keeps ? "notices.aside" : "notices.away")} title={t(notice.keeps ? "notices.aside" : "notices.away")} aria-describedby={Answer ? undefined : id} onClick={() => dismiss(notice.id)}>
          {Icon.x}
        </button>
      )}
    </li>
  );
}
