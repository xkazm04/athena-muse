// What goes out when the person signs. One thing is held, and one line says what it is (Sign.tsx); all of it, in the
// daemon's own words, is one touch away and covers it: their message, everything that goes with it, where it goes, what
// it costs and what holds from then on. A text that is too long for its place can be scrolled; nothing is left out of it.

import { useEffect, useRef } from "react";
import { t } from "../../locale/t";
import { dirFor, nth } from "./part";
import { Sign, type ToSign } from "./Sign";

/** More of the person's own words than this are set smaller, so that they can be seen at once. */
const MUCH = 90;

function Whole({ deck, meeting }: ToSign) {
  const shut = useRef<HTMLButtonElement>(null);
  useEffect(() => shut.current?.focus({ preventScroll: true }), []);
  const close = () => meeting?.deck({ do: "read", on: false });
  const long = deck.rows.filter((r) => r.long);
  const short = deck.rows.filter((r) => !r.long && !r.then);
  const then = deck.rows.filter((r) => r.then);
  return (
    <section
      className="lm-mt-card lm-mt-paper"
      style={nth(0)}
      aria-label={t("meet.paper.label")}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        close();
      }}
    >
      <header className="lm-mt-paper__head">
        <p>{t("meet.paper.label")}</p>
        <button ref={shut} type="button" className="lm-mt-go" data-plain="" onClick={close}>
          {t("meet.paper.all.close")}
        </button>
      </header>
      <dl>
        {long.map((r) => (
          <div key={r.term} className="lm-mt-paper__long" data-fine={r.fine ? "" : undefined} data-much={r.text.length > MUCH ? "" : undefined}>
            <dt>{r.term}</dt>
            {/* a box that scrolls can be reached by keyboard */}
            <dd tabIndex={0} role="region" aria-label={t("meet.paper.scroll", { term: r.term })} dir={dirFor(r.text)}>
              {r.text}
            </dd>
          </div>
        ))}
        <div className="lm-mt-paper__facts">
          {short.map((r) => (
            <div key={r.term}>
              <dt>{r.term}</dt>
              <dd dir={dirFor(r.text)}>{r.text}</dd>
            </div>
          ))}
        </div>
        {then.map((r) => (
          <div key={r.term} className="lm-mt-paper__then">
            <dt>{r.term}</dt>
            <dd dir={dirFor(r.text)}>{r.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export const Paper = (it: ToSign) => (it.deck.whole ? <Whole {...it} /> : <Sign {...it} />);
