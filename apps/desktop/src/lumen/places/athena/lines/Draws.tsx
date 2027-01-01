// The line draws (ADR 0228): it runs along under her and, without being lifted, becomes a sun, a tree, a head and a bow, one
// for each of the four parts. What they look like is what is in them (signs.ts). Pointed at, a sign is written once more by
// a light, and she says what is in it now.

import { useMemo } from "react";
import { useMain } from "../../../../main/store";
import { Material } from "../../../her/Material";
import { Seat } from "../../../her/Seat";
import { t, useLocale } from "../../../locale/t";
import { Teach } from "../kit";
import { dayAfter, dayKey } from "../model";
import { isYours, NAME, PLACES } from "../names";
import { useAthena } from "../store";
import { liesAt, useVeil } from "../../../her/lies";
import { type LeadProps, useNear, useSays, useTold } from "./lead";
import { Line } from "./Line";
import { bow, head, RAYS, sun, tree } from "./signs";
import { type At, type Piece, wayOf } from "./way";

const LINE = 0.655;
/** The signs stand between these two shares of the width, and take so much of the room each has. */
const FROM = 0.4;
const TO = 0.985;
const WIDE = 0.94;
/** The tree has a bough for each project, and at least and at most so many; the head as many curls. */
const BOUGHS = [5, 9] as const;
const CURLS = [5, 12] as const;
const TIES = 6;

/** Those with most stand in the middle. */
function middled(kept: number[]): number[] {
  const out: number[] = [];
  [...kept].sort((a, b) => b - a).forEach((n, i) => (i % 2 ? out.push(n) : out.unshift(n)));
  return out;
}
export function Draws({ days, now, w, h }: LeadProps) {
  const told = useTold(days, now);
  const says = useSays();
  const rtl = useLocale() === "ar";
  const lies = useMemo(() => liesAt(w, h, { line: LINE, x: 0.205, high: 0.94, under: h * 0.022, wide: 0.17 }), [w, h]);
  const { ly } = lies;
  const room = (w * (TO - FROM)) / PLACES.length;
  const high = Math.min(h * 0.35, room * 1.2);
  // what is read first stands where the page begins to be read
  const slot = (k: number) => w * FROM + room * (rtl ? PLACES.length - 1 - k : k);

  const spaces = useMain((s) => s.spaces);
  const facts = useAthena((s) => s.facts.data);
  const did = useMemo(() => {
    const today = dayKey(now);
    return Array.from({ length: RAYS }, (_, i) => days.get(dayAfter(today, i - RAYS + 1))?.did ?? 0);
  }, [days, now]);
  const kept = useMemo(() => {
    const all = spaces.map((s) => s.counts.facts).filter(Boolean).sort((a, b) => b - a).slice(0, BOUGHS[1]);
    while (all.length < BOUGHS[0]) all.push(0);
    return middled(all);
  }, [spaces]);
  const known = facts?.total ?? 0;
  const agreed = facts?.standing?.length ?? 0;

  const way = useMemo(() => {
    const wide = room * WIDE;
    const signs = [sun(wide, high, did), tree(wide, high, kept), head(wide, high, Math.min(CURLS[1], CURLS[0] + Math.round(Math.sqrt(known)))), bow(wide, high, Math.max(1, Math.min(TIES, agreed)))];
    const order = [0, 1, 2, 3].sort((a, b) => slot(a) - slot(b));
    const pieces: Piece[] = [];
    let at: At = [0, ly];
    let was = 0;
    for (const k of order) {
      const x = slot(k) + (room - wide) / 2;
      // the bow is of both: it goes from the one to the other
      const tint = PLACES[k] === "us" ? ([0, 1] as const) : ([isYours(PLACES[k]!) ? 1 : 0, isYours(PLACES[k]!) ? 1 : 0] as const);
      pieces.push({ points: [at, [x, ly]], tint: [was, tint[0]] });
      was = tint[1];
      pieces.push({ part: k, tint, points: signs[k]!.map(([u, v]): At => [x + u, ly + v]) });
      at = [x + wide, ly];
    }
    pieces.push({ points: [at, [w, ly]], tint: was });
    return wayOf(pieces);
  }, [did, kept, known, agreed, room, high, ly, w, rtl]); // eslint-disable-line react-hooks/exhaustive-deps -- `slot` is of these
  const { near, hold } = useNear((part) => [slot(PLACES.indexOf(part)) + room / 2, ly - high * 0.55]);
  useVeil(w * FROM, ly - high, w, ly, true);

  return (
    <>
      <Seat id="home" stand={lies.stand} />
      <Material />
      <div className="lm-ath-lead" data-lead="draws">
        <Line way={way} near={near} w={w} h={h} />
        <p className="lm-ath-says" dir="auto" style={{ left: w * FROM, width: w * (TO - FROM), bottom: h - ly + high + h * 0.045 }}>
          <span key={near ?? ""}>{near ? told[near].words : says}</span>
        </p>
        <nav aria-label={t("athena.places")}>
          {PLACES.map((k, i) => (
            <button key={k} type="button" className="lm-ath-way" data-part={k} data-yours={isYours(k) ? "" : undefined} style={{ left: slot(i), width: room, top: ly - high, paddingTop: high + 16 }} {...hold(k)}>
              <b>{t(NAME[k])}</b>
              <small data-needs={told[k].needs ? "" : undefined}>{told[k].much}</small>
              <span className="lm-announce">{told[k].words}</span>
            </button>
          ))}
        </nav>
        <div className="lm-ath-below" style={{ left: w * FROM, width: w * (TO - FROM) }}>
          <Teach />
        </div>
      </div>
    </>
  );
}
