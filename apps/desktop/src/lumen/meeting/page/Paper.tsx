// What goes out when the person signs, whole: their own words, everything that goes with them, and beside it
// where they go and what that costs. The instruction that goes with them is written for a machine, so what it says
// stands there in one sentence, and one touch shows all of it. A text that is too long for its place can be
// scrolled; nothing is left out of it.

import { useState } from "react";
import { t } from "../../locale/t";
import type { Meeting } from "../talk";
import type { Deck, Row } from "../view";
import { dirFor, nth } from "./part";

/** More of the person's own words than this are set smaller, so that they can be seen at once. */
const MUCH = 90;

function Long({ row }: { row: Row }) {
  const [whole, setWhole] = useState(!row.short);
  if (!whole)
    return (
      <div className="lm-mt-paper__long">
        <dt>{row.term}</dt>
        <dd data-short="">
          {row.short}{" "}
          <button type="button" className="lm-mt-link" onClick={() => setWhole(true)}>
            {t("meet.paper.with.all")}
          </button>
        </dd>
      </div>
    );
  return (
    <div className="lm-mt-paper__long" data-fine={row.fine ? "" : undefined} data-much={row.text.length > MUCH ? "" : undefined}>
      <dt>{row.term}</dt>
      {/* a box that scrolls can be reached by keyboard */}
      <dd tabIndex={0} role="region" aria-label={t("meet.paper.scroll", { term: row.term })} dir={dirFor(row.text)}>
        {row.text}
      </dd>
    </div>
  );
}

export function Paper({ deck, meeting }: { deck: Extract<Deck, { kind: "paper" }>; meeting: Meeting | null }) {
  const long = deck.rows.filter((r) => r.long);
  const short = deck.rows.filter((r) => !r.long && !r.then);
  const then = deck.rows.filter((r) => r.then);
  return (
    <section className="lm-mt-card lm-mt-paper" style={nth(0)} aria-label={t("meet.paper.label")} aria-busy={deck.busy || undefined}>
      <header className="lm-mt-paper__head">
        <p>{deck.problem ? null : deck.how}</p>
        <button type="button" className="lm-mt-go" data-plain="" onClick={() => meeting?.deck({ do: "other" })}>
          {deck.no}
        </button>
      </header>
      {deck.busy ? <p className="lm-mt-paper__busy">{t("meet.paper.busy")}</p> : null}
      {deck.problem ? (
        <p className="lm-mt-problem" role="alert" dir={dirFor(deck.problem)}>
          {deck.problem}
        </p>
      ) : null}
      {deck.rows.length ? (
        <dl>
          {long.map((r) => (
            <Long key={r.term} row={r} />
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
      ) : null}
    </section>
  );
}
