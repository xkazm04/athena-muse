// What she would change, where what was last done stands (ADR 0186): her sentence, and under it one line for
// each thing the person can say yes or no to. A line that is answered stays, as done, until the next step, so
// nothing moves under the pointer; the keyboard goes on to the next line, never onto its button, which a key
// still held would press.

import type { ReactNode } from "react";
import type { Lab, LabOfferPart } from "../../lib/contract";
import { andList, comma } from "../locale/format";
import { isolated, t, type MessageKey } from "../locale/t";
import { impactOf, onlyHits } from "./above/impact";
import { nameOf } from "./model";
import { linesOf, needing, partDid, type OfferLine, type OfferSign } from "./offers";
import { answerOffer, useLab } from "./store";
import { useAttention } from "./views/attention";
import { show } from "./views/Switch";

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={d} />
  </svg>
);
const SIGN: Record<OfferSign, { icon: ReactNode; word: MessageKey }> = {
  new: { icon: icon("M12 5v14M5 12h14"), word: "lab.offer.new" },
  changed: { icon: icon("M5 19l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18l-4 1Z"), word: "lab.offer.changed" },
  moved: { icon: icon("M4 12h15M13 6l6 6-6 6"), word: "lab.offer.moved" },
  tied: { icon: icon("M9.5 14.5l5-5M8 11l-2.5 2.5a3.5 3.5 0 0 0 5 5L13 16M11 8l2.5-2.5a3.5 3.5 0 0 1 5 5L16 13"), word: "lab.offer.tied" },
  out: { icon: icon("M5 12h14"), word: "lab.offer.out" },
  clash: { icon: icon("M6 6l12 12M18 6 6 18"), word: "lab.offer.clash" },
  order: { icon: icon("M4 6h16M6 12h5M13 12h5M6 17h5M13 17h5"), word: "lab.offer.order" },
  look: { icon: icon("M3 12c2.5-4 5.5-6 9-6s6.5 2 9 6c-2.5 4-5.5 6-9 6s-6.5-2-9-6ZM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"), word: "lab.offer.look" },
};

export interface OfferProps {
  lab: Lab;
  /** The decisions the part pointed at means; null while none is. */
  onOffer: (ids: string[] | null) => void;
}

export function Offer({ lab, onOffer }: OfferProps): ReactNode {
  const offered = useLab((s) => s.offered);
  const busy = useLab((s) => !!s.move);
  const talks = useLab((s) => s.talks);
  // what it touches is seen on the design, and is no line to be answered here
  const whole = linesOf(lab, offered);
  const lines = whole.filter((l) => !onlyHits(l.part));
  const hits = impactOf(lab)?.hits.length ?? 0;
  if (!lines.length) return null;
  const open = lines.filter((l) => !l.done);
  // while she talks her answer stands by itself, and is not said over them again
  const says = talks && (lab.offer ?? offered?.offer)?.why === "words" ? t("lab.put.offer") : lab.offer ? (lab.offer.reply ?? t("lab.offer.own")) : (offered?.offer.reply ?? t("lab.offer.own"));
  // the line after the one just answered, or the first that waits still
  const from = lines.findIndex((l) => l.part.id === offered?.at);
  const next = lines.slice(from + 1).find((l) => !l.done) ?? open[0];
  const parts = lines.map((l) => l.part);
  const all = whole.filter((l) => !l.done).map((l) => l.part.id);
  return (
    <section className="lm-offer" aria-label={t("lab.offer")}>
      <p className="lm-lab-told__reply" dir="auto">
        {says}
      </p>
      <ul className="lm-offer__parts" role="list" data-many={lines.length > 6 ? "" : undefined}>
        {lines.map((l) => (
          <Line key={l.part.id} line={l} parts={parts} next={l === next} busy={busy} onOffer={onOffer} />
        ))}
      </ul>
      {hits ? (
        <button type="button" className="lm-link lm-offer__touches" onClick={() => show("above")}>
          {t("lab.above.touches", { n: hits })}
        </button>
      ) : null}
      {all.length > 1 ? (
        <div className="lm-offer__all">
          <button type="button" className="lm-link" aria-disabled={busy || undefined} onClick={() => void answerOffer(all, [])}>
            {hits ? t("lab.above.take") : t("lab.offer.take.all", { n: open.length })}
          </button>
          <button type="button" className="lm-link" aria-disabled={busy || undefined} onClick={() => void answerOffer([], all)}>
            {t("lab.offer.leave.all")}
          </button>
        </div>
      ) : null}
    </section>
  );
}

const DONE: Record<NonNullable<OfferLine["done"]>, MessageKey> = { took: "lab.offer.took", left: "lab.offer.left", gone: "lab.offer.gone" };

function Line({ line, parts, next, busy, onOffer }: { line: OfferLine; parts: readonly LabOfferPart[]; next: boolean; busy: boolean; onOffer: OfferProps["onOffer"] }) {
  const { part, lab, done } = line;
  const { sign, name, says } = partDid(lab, parts, part);
  const { with: also, after } = needing(parts, part.id);
  const named = (of: readonly LabOfferPart[]) => andList(of.map((p) => isolated(partDid(lab, parts, p).name)));
  const lit = useAttention((s) => !done && s.part === part.id);
  const point = () => {
    // the same part at its ghost on the canvas
    useAttention.setState({ part: done ? null : part.id });
    onOffer(done ? null : part.changed.map((c) => c.id).concat(line.on).filter((id) => nameOf(lab, id) !== null));
  };
  const leave = () => {
    useAttention.setState({ part: null });
    onOffer(null);
  };
  const takes = also.length && !done ? t("lab.offer.with", { names: named(also) }) : "";
  return (
    <li className="lm-offer__part lm-say-line" data-lit={lit ? "" : undefined} data-sign={sign} data-done={done} data-offer-next={next ? "" : undefined} tabIndex={-1} onPointerEnter={point} onPointerLeave={leave} onFocus={point} onBlur={leave}>
      <span className="lm-offer__sign" title={t(SIGN[sign].word)}>
        {SIGN[sign].icon}
        <span className="lm-lab-sr">{t(SIGN[sign].word) + comma()}</span>
      </span>
      <span className="lm-offer__words">
        <b className="lm-offer__name" dir="auto">
          {name}
        </b>
        {says.map((s, i) => (
          <span key={i} className="lm-offer__says">
            {s.was !== undefined ? (
              <>
                <span className="lm-lab-sr">{t("lab.offer.was")}</span>
                <del dir="auto" title={s.was}>
                  {s.was}
                </del>
                <span className="lm-lab-sr">{t("lab.offer.now")}</span>
              </>
            ) : null}
            <span dir="auto" title={s.now} data-now={s.was !== undefined ? "" : undefined}>
              {s.now}
            </span>
          </span>
        ))}
        {takes ? <span className="lm-offer__with">{takes}</span> : null}
      </span>
      {done ? (
        <span className="lm-offer__done">{t(DONE[done])}</span>
      ) : (
        <span className="lm-offer__do">
          <button type="button" className="lm-offer__take" aria-label={t("lab.offer.take.of", { name })} title={takes || undefined} aria-disabled={busy || undefined} onClick={(e) => (e.detail > 1 ? undefined : void answerOffer([part.id], []))}>
            {t("lab.offer.take")}
          </button>
          <button type="button" className="lm-offer__leave" aria-label={t("lab.offer.leave.of", { name })} title={after.length ? t("lab.offer.after", { names: named(after) }) : undefined} aria-disabled={busy || undefined} onClick={(e) => (e.detail > 1 ? undefined : void answerOffer([], [part.id]))}>
            {t("lab.offer.leave")}
          </button>
        </span>
      )}
    </li>
  );
}
