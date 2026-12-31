// The line parts (ADR 0228): under her it is one cord, and past her it comes apart into the four strands it was twisted of.
// Each goes its own way to the side, and on each one of the four parts stands and says one sentence of now. The lights on a
// strand are what is in that part: a day by how much she did on it, a project by what she keeps for it, a thing she knows,
// an agreement.

import { useMemo } from "react";
import { useMain } from "../../../../main/store";
import { Material } from "../../../her/Material";
import { Seat } from "../../../her/Seat";
import { frameOf } from "../../../home/poses";
import { t, useLocale } from "../../../locale/t";
import { Teach } from "../kit";
import { dayAfter, dayKey } from "../model";
import { isYours, NAME, PLACES } from "../names";
import { useAthena } from "../store";
import { liesAt, type LeadProps, useNear, useSays, useTold, useVeil } from "./lead";
import { Line } from "./Line";
import type { Mark } from "./thread";
import { type At, nearest, type Piece, through, wayOf } from "./way";

/** In a low window the line lies higher, for what stands under it. */
const LINE = (h: number) => (h <= 820 ? 0.69 : 0.72);
/** Where the cord begins to part, and where the strands lie level, as shares of the width. */
const PARTS = 0.335;
const LEVEL = 0.52;
/** The words end here. */
const END = 0.955;
/** The uppermost strand has the words of its part over it, and those stand under the bar. */
const TOP = 0.128;
/** How thick the cord is, and how far it goes for one turn, in px. */
const THICK = 4.4;
const TURN = 210;
/** Lights on a strand: so many at most, so far apart (px), and as large as the most and the least. */
const LIGHTS = 34;
const APART = 18;
const LARGE = 5.2;
const SMALL = 1.9;

/** Each amount as the size of a light. */
function sized(all: readonly number[]): number[] {
  const most = Math.max(1, ...all);
  return all.map((n) => (n ? SMALL + (LARGE - SMALL) * Math.sqrt(n / most) : 0));
}

export function Parts({ days, now, w, h }: LeadProps) {
  const told = useTold(days, now);
  const says = useSays();
  const rtl = useLocale() === "ar";
  const lies = useMemo(() => liesAt(w, h, { line: LINE(h), x: 0.215, under: h * 0.024, wide: 0.19 }), [w, h]);
  const { ly } = lies;
  const [from, to] = [w * LEVEL, w * END];
  const top = frameOf(h).bar + h * TOP;
  const level = (k: number) => Math.round(top + ((ly - top) * k) / (PLACES.length - 1));

  const spaces = useMain((s) => s.spaces);
  const facts = useAthena((s) => s.facts.data);
  const lights = useMemo((): number[][] => {
    const today = dayKey(now);
    const many = Math.min(LIGHTS, Math.floor((to - from) / APART));
    const did = Array.from({ length: many }, (_, i) => days.get(dayAfter(today, -i))?.did ?? 0);
    const kept = spaces.map((s) => s.counts.facts).filter(Boolean).sort((a, b) => b - a);
    const same = (n: number) => Array.from({ length: Math.min(many, n) }, () => 2.6);
    return [sized(did), sized(kept).slice(0, many), same(facts?.total ?? 0), sized((facts?.standing ?? []).map(() => 1)).slice(0, many)];
  }, [days, now, spaces, facts, from, to]);

  const { way, marks } = useMemo(() => {
    const parts = w * PARTS;
    const pieces: Piece[] = PLACES.flatMap((k, part): Piece[] => {
      const tint = isYours(k) ? 1 : 0;
      const y = level(part);
      const cord: At[] = [];
      // it is twisted more loosely the nearer it comes to where it parts
      const off = (x: number) => THICK * (1 + 1.6 * Math.max(0, x / parts - 0.6)) * Math.sin((x / TURN) * Math.PI * 2 + (part * Math.PI) / 2);
      for (let x = 0; x <= parts; x += 8) cord.push([x, ly + off(x)]);
      const [lx, lly] = cord.at(-1)!;
      const free = from - lx;
      const rise = y - lly;
      const goes = Math.abs(rise) < 24 ? [[lx + free * 0.5, lly + rise * 0.8] as At] : [[lx + free * 0.3, lly + rise * 0.1] as At, [lx + free * 0.52, lly + rise * 0.46] as At, [lx + free * 0.76, lly + rise * 0.92] as At];
      return [{ begins: true, tint, part, points: [...cord, ...through([[lx, lly], ...goes, [from, y]], true).slice(1), [w, y]] }];
    });
    const way = wayOf(pieces);
    const marks: Mark[] = lights.flatMap((all, part) =>
      all.flatMap((r, i) => (r ? [{ part, r, i: nearest(way, rtl ? to - 6 - i * APART : from + 6 + i * APART, level(part)).i }] : [])),
    );
    return { way, marks };
  }, [w, h, ly, lights, rtl]); // eslint-disable-line react-hooks/exhaustive-deps -- all else is of these

  const { near, hold } = useNear((part) => [from + 40, level(PLACES.indexOf(part)) - 30]);
  useVeil(from - 30, frameOf(h).bar, w, ly, true);
  const room = level(1) - level(0);
  return (
    <>
      <Seat id="home" stand={lies.stand} />
      <Material />
      <div className="lm-ath-lead" data-lead="parts">
        <Line way={way} marks={marks} near={near} w={w} h={h} />
        <nav aria-label={t("athena.places")}>
          {PLACES.map((k, i) => (
            <button key={k} type="button" className="lm-ath-strand" data-part={k} data-yours={isYours(k) ? "" : undefined} style={{ left: from, width: to - from, top: level(i) - room + 16, height: room }} {...hold(k)}>
              <span>
                <b>{t(NAME[k])}</b>
                <small data-needs={told[k].needs ? "" : undefined}>{told[k].much}</small>
              </span>
              <span dir="auto">{told[k].words}</span>
            </button>
          ))}
        </nav>
        <div className="lm-ath-under" style={{ top: ly + 18 }}>
          <p className="lm-ath-says">{says}</p>
          <Teach />
        </div>
      </div>
    </>
  );
}
