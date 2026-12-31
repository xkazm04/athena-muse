// The line is written (ADR 0228): four words stand in it, in the letters of the first meeting, whose bars are the line. Where
// the hand goes the letters rise out of it and the others give way, and she says what is behind that word now.

import { useLayoutEffect, useMemo, useRef } from "react";
import { Material } from "../../../her/Material";
import { Seat } from "../../../her/Seat";
import { t, useLocale } from "../../../locale/t";
import { Teach } from "../kit";
import { isYours, NAME, PLACES } from "../names";
import { liesAt, type LeadProps, useNear, useSays, useTold, useVeil } from "./lead";
import { Letters, layWords, type Written } from "./letters";
import { useHand, useOwnLine } from "./Line";

/** In a low window the line lies higher, for what stands under it. */
const LINE = (h: number) => (h <= 820 ? 0.605 : 0.64);
/** The letters at rest, a share of the window's height, and the room they take once they have risen. */
const HIGH = 0.066;
const RISEN = 1.88;

export function Words({ days, now, w, h }: LeadProps) {
  const told = useTold(days, now);
  const says = useSays();
  const locale = useLocale();
  const lies = useMemo(() => liesAt(w, h, { line: LINE(h), under: h * HIGH * 0.95 }), [w, h]);
  const { ly } = lies;
  const words = useMemo((): Written[] => {
    const all = PLACES.map((k, part): Written => ({ part, text: t(`athena.word.${k}`), tint: k === "us" && locale !== "ar" ? [1, 0] : isYours(k) ? 1 : 0 }));
    return locale === "ar" ? all.reverse() : all;
  }, [locale]);
  const { spots, h: high } = useMemo(() => layWords(words, w, h * HIGH), [words, w, h]);
  const spot = (k: number) => spots.find((s) => s.part === k)!;
  const { near, hold } = useNear((part) => [(spot(PLACES.indexOf(part)).from + spot(PLACES.indexOf(part)).to) / 2, ly]);

  const ref = useRef<HTMLCanvasElement>(null);
  const line = useRef<Letters | null>(null);
  useOwnLine();
  useHand(line);
  useLayoutEffect(() => {
    const it = new Letters(ref.current!);
    line.current = it;
    return () => it.dispose();
  }, []);
  useLayoutEffect(() => {
    line.current?.size(w, h);
    line.current?.write(words, ly, h * HIGH);
  }, [words, ly, w, h]);
  useLayoutEffect(() => line.current?.point(near ? PLACES.indexOf(near) : -1), [near]);

  const under = (high * RISEN) / 2 + 8;
  useVeil(0, ly - high / 2 - h * 0.03, w, ly + high / 2, true);

  return (
    <>
      <Seat id="home" stand={lies.stand} />
      <Material />
      <div className="lm-ath-lead" data-lead="words">
        <canvas ref={ref} className="lm-ath-drawn" aria-hidden="true" />
        <nav aria-label={t("athena.places")}>
          {PLACES.map((k, i) => {
            const { from, to } = spot(i);
            const more = high * 1.05;
            return (
              <button key={k} type="button" className="lm-ath-way" data-part={k} data-yours={isYours(k) ? "" : undefined} style={{ left: from - more, width: to - from + 2 * more, top: ly - under, paddingTop: 2 * under }} {...hold(k)}>
                <small data-needs={told[k].needs ? "" : undefined}>{told[k].much}</small>
                <span className="lm-announce">
                  {t(NAME[k])}. {told[k].words}
                </span>
              </button>
            );
          })}
        </nav>
        <div className="lm-ath-under" style={{ top: ly + under + 30 }}>
          <p className="lm-ath-says" dir="auto">
            <span key={near ?? ""}>{near ? told[near].words : says}</span>
          </p>
          <Teach />
        </div>
      </div>
    </>
  );
}
