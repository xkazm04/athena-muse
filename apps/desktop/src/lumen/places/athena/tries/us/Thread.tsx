// The two of them as two threads that are one (ADR 0228): hers and the person's go along the time they know each other, and
// each thing they agreed on is a light that holds them together, on the day it was said. Under them stands how she is with
// the person now.

import { useMemo, useRef, useState } from "react";
import type { MemoryRow } from "../../../../../lib/contract";
import { TONE_DIAL_MAX } from "../../../../../lib/contract";
import { useLocale, t } from "../../../../locale/t";
import { DIALS, reply, toneName } from "../../../../setup/tone";
import { Refusal } from "../../../parts";
import { PutRight, Room } from "../../facts";
import { Teach, Waiting } from "../../kit";
import { layRows } from "../../model";
import { useBox, Woven } from "../../scenes/Scenes";
import { dated } from "../../words";
import { useAgreed, useManner } from "./how";
import { Asks, Calls, KeptWays, Styles } from "./parts";

/** So wide are the words of one of them, in px, and so high three lines and the day. */
const WIDE = 218;
const HIGH = 92;
/** The two threads have so much of the height. */
const BAND = 0.3;

export function Thread() {
  const { ready, d, move, wear, why } = useManner();
  const { facts, agreed } = useAgreed();
  const [open, setOpen] = useState<string | null>(null);
  const fact = agreed.find((f) => f.id === open);
  return (
    <div className="lm-ath-boards" data-of="thread">
      <section className="lm-ath-board" data-yours="">
        <header>
          <h3>{t("athena.agreed")}</h3>
          {facts.data?.room && agreed.length ? <Room {...facts.data.room} /> : null}
          <Teach most={2} />
        </header>
        <Waiting part={facts} />
        {facts.data ? <Along agreed={agreed} open={open} onOpen={setOpen} /> : null}
        {fact ? (
          <div className="lm-ath-held">
            <PutRight key={fact.id} fact={fact} onDone={() => setOpen(null)} />
          </div>
        ) : null}
      </section>
      <section className="lm-ath-board">
        <header>
          <h3>{ready ? toneName(d) : ""}</h3>
          <Styles d={d} onWear={wear} />
        </header>
        <div className="lm-ath-scroll">
          <div className="lm-ath-dials">
            {DIALS.map(({ k, label, words }) => (
              <label key={k}>
                <span>{t(label)}</span>
                <input type="range" min={0} max={TONE_DIAL_MAX} step={1} value={d[k]} aria-valuetext={t(words[d[k]]!)} onChange={(e) => move(k, Number(e.target.value))} />
                <em>{t(words[d[k]]!)}</em>
              </label>
            ))}
          </div>
          <blockquote className="lm-ath-sounds" aria-live="polite">
            {reply(d)}
          </blockquote>
          <Refusal text={why} />
        </div>
      </section>
      <section className="lm-ath-board">
        <div className="lm-ath-scroll">
          <Calls />
          <KeptWays />
        </div>
      </section>
      <section className="lm-ath-board">
        <div className="lm-ath-scroll">
          <Asks />
        </div>
      </section>
    </div>
  );
}

function Along({ agreed, open, onOpen }: { agreed: readonly MemoryRow[]; open: string | null; onOpen: (id: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { w, h } = useBox(ref, { w: 1200, h: 330 });
  const mirror = useLocale() === "ar";
  const rows = Math.max(1, Math.floor((h * (1 - BAND)) / 2 / HIGH));
  const { said, dots } = useMemo(() => {
    const old = [...agreed].reverse();
    const first = Date.parse(old[0]?.created ?? "");
    const last = Math.max(Date.now(), first + 1);
    const begin = w * 0.08;
    const room = w - WIDE - begin;
    // by the day it was said, and as far apart as their words need where there is room for that
    const even = room / Math.max(1, old.length);
    let from = -Infinity;
    const all = old.map((of, i) => {
      const at = begin + room * 0.94 * ((Date.parse(of.created) - first) / (last - first));
      from = Math.min(begin + room - (old.length - 1 - i) * Math.min(even, 60), Math.max(at, from + Math.min(even, 60)));
      return { of, at: from, wide: WIDE };
    });
    const [over, under] = [all.filter((_, i) => i % 2 === 0), all.filter((_, i) => i % 2)].map((some) => layRows(some, rows));
    return { said: [...over!.laid.map((l) => ({ ...l, side: -1 })), ...under!.laid.map((l) => ({ ...l, side: 1 }))], dots: all };
  }, [agreed, w, rows]);
  const mid = h / 2;
  return (
    <div ref={ref} className="lm-ath-along">
      <svg className="lm-ath-pic" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <g transform={`translate(0 ${mid - (h * BAND) / 2})`}>
          <Woven w={w} h={h * BAND} turns={Math.max(7, Math.round(w / 130))} held={0} begins={0.07} />
        </g>
        {dots.map(({ of, at }) => (
          <g key={of.id} className="lm-ath-lights" data-on={of.id === open || undefined}>
            <circle cx={at} cy={mid} r="14" />
            <circle cx={at} cy={mid} r="5" />
          </g>
        ))}
        {said.map(({ of, at, row, side }) => (
          <path key={of.id} className="lm-ath-along__stem" d={`M${at} ${mid + side * 10}V${mid + side * ((h * BAND) / 2 + 10 + row * HIGH)}`} />
        ))}
      </svg>
      {agreed.length ? (
        <ul aria-label={t("athena.agreed")}>
          {said.map(({ of, at, row, side }) => {
            const far = (h * BAND) / 2 + 10 + row * HIGH;
            return (
              <li key={of.id} data-ref={of.line} data-side={side < 0 ? "over" : "under"} style={{ inlineSize: WIDE, [mirror ? "right" : "left"]: at, ...(side < 0 ? { bottom: h - mid + far - 18 } : { top: mid + far - 18 }) }}>
                <button type="button" aria-expanded={of.id === open} onClick={() => onOpen(of.id === open ? null : of.id)}>
                  <small>{dated(of.created)}</small>
                  <span dir="auto">{of.line}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="lm-ath-quiet">{t("athena.agreed.none")}</p>
      )}
    </div>
  );
}
