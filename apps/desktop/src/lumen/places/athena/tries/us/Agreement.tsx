// The two of them as a paper they both hold to (ADR 0228): two pages side by side, in numbered lines. On the first is how she
// is with the person, each line with its place to change it; on the second what they agreed on and what is never done without
// a signature. The next line is still empty, and is begun in the question box.

import { Fragment, type ReactNode, useId, useState } from "react";
import { type MannerCheckins, type MemoryRow, PERSON_NAME_MAX, TONE_DIAL_MAX } from "../../../../../lib/contract";
import { useStand } from "../../../../athenas/known";
import { useKept } from "../../../../avatar/now";
import { motifOf } from "../../../../her/motifs";
import { t, wordsDir } from "../../../../locale/t";
import { DIALS, reply } from "../../../../setup/tone";
import { writeAsk } from "../../../../shell/state";
import { Refusal } from "../../../parts";
import { PutRight, Room } from "../../facts";
import { Waiting } from "../../kit";
import { originOf } from "../../words";
import { AREAS, FIRSTS, useAgreed, useAsks, useCalls, useManner } from "./how";
import { KeptWays, Styles } from "./parts";

export function Agreement() {
  const manner = useManner();
  const calls = useCalls();
  const { facts, agreed } = useAgreed();
  const { rules, asks } = useAsks();
  const { who } = useStand(useKept().form);
  const own = DIALS.length + 2;
  return (
    <div className="lm-ath-boards" data-of="paper">
      <section className="lm-ath-board" aria-label={t("athena.us.how")}>
        <header>
          <h3>{t("athena.us.how")}</h3>
          <Styles d={manner.d} onWear={manner.wear} />
        </header>
        {manner.ready && calls.ready ? (
          <div className="lm-ath-scroll">
            <ol className="lm-ath-lines-of">
              <Line n={1} name={t("athena.us.name")}>
                {(id) => (
                  <form onSubmit={(e) => (e.preventDefault(), calls.keep())}>
                    <input id={id} dir="auto" autoComplete="given-name" maxLength={PERSON_NAME_MAX} placeholder={t("athena.us.name.none")} value={calls.name} onChange={(e) => calls.write(e.target.value)} />
                    {calls.changed ? (
                      <button type="submit" className="lm-ath-do" data-first="">
                        {t("athena.right.keep")}
                      </button>
                    ) : null}
                  </form>
                )}
              </Line>
              {calls.typing ? <li className="lm-ath-quiet">{t("athena.us.name.why")}</li> : null}
              <Line n={2} name={t("athena.us.first")}>
                {(id) => (
                  <select id={id} value={calls.first} onChange={(e) => calls.speak(e.target.value as MannerCheckins)}>
                    {FIRSTS.map((v) => (
                      <option key={v} value={v}>
                        {t(`athena.us.first.pick.${v}`)}
                      </option>
                    ))}
                  </select>
                )}
              </Line>
              {DIALS.map(({ k, label, words }, i) => (
                <Line key={k} n={i + 3} name={t(label)}>
                  {(id) => (
                    <select id={id} value={manner.d[k]} onChange={(e) => manner.move(k, Number(e.target.value))}>
                      {Array.from({ length: TONE_DIAL_MAX + 1 }, (_, n) => (
                        <option key={n} value={n}>
                          {t(words[n]!)}
                        </option>
                      ))}
                    </select>
                  )}
                </Line>
              ))}
            </ol>
            <figure className="lm-ath-sounds">
              <figcaption>{t("athena.us.when", { situation: t("setup.tone.situation") })}</figcaption>
              <blockquote aria-live="polite">{reply(manner.d)}</blockquote>
            </figure>
            <Refusal text={manner.why || calls.why} />
            <KeptWays />
          </div>
        ) : (
          <Waiting part={{ data: null, problem: "" }} />
        )}
        <footer className="lm-ath-signs">
          <span>
            <svg viewBox="-20 -16 40 32" aria-hidden="true">
              <path d={motifOf(who).flies} />
            </svg>
            {t("brand.name")}
          </span>
          <span data-yours="" dir="auto">
            {calls.name || t("athena.us.you")}
          </span>
        </footer>
      </section>
      <section className="lm-ath-board" data-yours="">
        <header>
          <h3>{t("athena.agreed")}</h3>
          {facts.data?.room && agreed.length ? <Room {...facts.data.room} /> : null}
        </header>
        <div className="lm-ath-scroll">
          <ol className="lm-ath-lines-of" aria-label={t("athena.agreed")}>
            {agreed.map((f, i) => (
              <Agreed key={f.id} fact={f} n={own + i + 1} />
            ))}
            <li data-next="">
              <i>{own + agreed.length + 1}</i>
              <span>
                <button type="button" className="lm-ath-do" onClick={() => writeAsk(t("athena.teach.always.words"))}>
                  {t("athena.teach.always")}
                </button>
                <button type="button" className="lm-ath-do" onClick={() => writeAsk(t("athena.teach.never.words"))}>
                  {t("athena.teach.never")}
                </button>
              </span>
            </li>
          </ol>
          <Waiting part={facts} />
          <h3>{t("athena.us.rules")}</h3>
          <Waiting part={rules} />
          <dl className="lm-ath-never">
            {AREAS.map((a) => {
              const of = asks.filter((r) => r.area === a);
              return of.length ? (
                <Fragment key={a}>
                  <dt>{t(`athena.us.area.${a}`)}</dt>
                  <dd>
                    {of.map((r) => (
                      <span key={r.covers} dir={wordsDir(r.covers)} data-ref={r.covers} title={r.reason}>
                        {r.covers}
                      </span>
                    ))}
                  </dd>
                </Fragment>
              ) : null;
            })}
          </dl>
        </div>
      </section>
    </div>
  );
}

function Line({ n, name, children }: { n: number; name: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <li data-ref={name}>
      <i aria-hidden="true">{n}</i>
      <label htmlFor={id}>{name}</label>
      {children(id)}
    </li>
  );
}

/** One thing they agreed on; pressed, it is put right where it stands. */
function Agreed({ fact, n }: { fact: MemoryRow; n: number }) {
  const [open, setOpen] = useState(false);
  return (
    <li data-ref={fact.line} data-open={open || undefined}>
      <i aria-hidden="true">{n}</i>
      {open ? (
        <PutRight fact={fact} onDone={() => setOpen(false)} />
      ) : (
        <button type="button" onClick={() => setOpen(true)}>
          <span dir="auto">{fact.line}</span>
          <small>{originOf(fact)}</small>
        </button>
      )}
    </li>
  );
}
