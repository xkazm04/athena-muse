// What is held to sign (ADR 0238): one button that hangs from the line under her sentence and fills while it is held. A
// click on it signs nothing. How full it is goes to the stylesheet with every picture (--lm-mt-p, 0 to 1), past React.

import "./sign.css";
import { type PointerEvent, useEffect, useRef } from "react";
import { t } from "../../locale/t";
import type { Meeting } from "../talk";
import type { Deck } from "../view";
import { Mark } from "./marks";
import { dirFor } from "./part";

export interface ToSign {
  deck: Extract<Deck, { kind: "paper" }>;
  meeting: Meeting | null;
}

/** A pill that fills from its beginning. Its words are there twice: on its ground, and on what has filled it. */
function Hold({ deck, meeting }: ToSign) {
  const at = useRef<HTMLButtonElement>(null);
  const seal = meeting?.seal;
  useEffect(
    () =>
      seal?.watch((share) => {
        const el = at.current;
        if (!el) return;
        el.style.setProperty("--lm-mt-p", share.toFixed(4));
        el.toggleAttribute("data-held", share > 0);
      }),
    [seal],
  );
  const up = (e: PointerEvent<HTMLButtonElement>, lost?: boolean) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    seal?.press(false, lost);
  };
  const label = t("meet.paper.hold", { engine: deck.engine });
  const words = (
    <>
      <Mark id={deck.mark} />
      {label}
    </>
  );
  return (
    <button
      ref={at}
      type="button"
      className="lm-mt-hold"
      data-hold=""
      aria-label={label}
      aria-describedby="lm-mt-hold-says"
      aria-disabled={deck.busy || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // the hand keeps it until it lets go, wherever it goes
        e.currentTarget.setPointerCapture?.(e.pointerId);
        seal?.press(true);
      }}
      onPointerUp={(e) => up(e)}
      onPointerCancel={(e) => up(e, true)}
      onBlur={() => seal?.press(false, true)}
      // a finger that rests on it would ask for a menu
      onContextMenu={(e) => e.preventDefault()}
    >
      <span>{words}</span>
      <span aria-hidden="true" data-full="">
        {words}
      </span>
    </button>
  );
}

/** What is held, and under it, quiet: what it is in plain words, the way to all of it, and the way out. */
export function Sign({ deck, meeting }: ToSign) {
  return (
    <section className="lm-mt-sign" aria-label={t("meet.paper.page")} aria-busy={deck.busy || undefined}>
      {deck.problem ? (
        <p className="lm-mt-problem" role="alert" dir={dirFor(deck.problem)}>
          {deck.problem}
        </p>
      ) : (
        <>
          <i className="lm-mt-sign__thread" aria-hidden="true" />
          <Hold deck={deck} meeting={meeting} />
        </>
      )}
      <div className="lm-mt-sign__under">
        {deck.problem ? null : (
          <p id="lm-mt-hold-says" dir="auto">
            {deck.busy ? t("meet.paper.busy") : [t("meet.paper.one"), ...deck.says].map((x) => <span key={x}>{x}</span>)}
          </p>
        )}
        <nav>
          {deck.rows.length ? (
            <button type="button" className="lm-mt-link" onClick={() => meeting?.deck({ do: "read", on: true })}>
              {t("meet.paper.all")}
            </button>
          ) : null}
          <button type="button" className="lm-mt-link" onClick={() => meeting?.deck({ do: "other" })}>
            {t("meet.paper.no")}
          </button>
        </nav>
      </div>
    </section>
  );
}
