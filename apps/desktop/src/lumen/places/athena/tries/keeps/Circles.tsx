// What she knows of the person, by who finds it (ADR 0228): the nearer to the middle, the fewer. Inside is what stays between
// the two of them, then what one project finds, and outside what every project does; on each ring the newest is at the top
// and the older ones go on with the clock. What is pointed at is read in the middle, and put right beside.

import { type CSSProperties, useMemo, useRef, useState } from "react";
import { CORE } from "../../../../../lib/contract";
import { t } from "../../../../locale/t";
import { useTyped } from "../../facts";
import { Teach, Waiting } from "../../kit";
import { useMain } from "../../../../../main/store";
import { originOf, whoFinds } from "../../words";
import { Find, OfYou, Opened, refOf, SaidWith, Things } from "./acts";
import { REACHES, reachOf, type Reach, RINGS, ringsOf } from "./model";
import { useBox, useEverything, useHolding } from "./read";

/** From the outer ring to the panel's edge, px; and so much wider than high they may be. */
const EDGE = 26;
const WIDER = 1.3;
/** So few are read beside their marks as well. */
const FEW = 12;

export function Circles() {
  const all = useEverything("you");
  const spaces = useMain((s) => s.spaces);
  const [typed, words, setTyped] = useTyped();
  const everything = useMemo(() => all.data?.rows ?? [], [all.data]);
  const holding = useHolding(everything, words);
  const [ring, setRing] = useState<Reach | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const { w, h } = useBox(field, { w: 860, h: 600 });
  const ry = h / 2 - EDGE;
  const rx = Math.min(w / 2 - EDGE, ry * WIDER);
  const { dots, room } = useMemo(() => ringsOf(everything, rx, ry), [everything, rx, ry]);
  const lit = useMemo(() => new Set(holding.map((f) => f.id)), [holding]);
  const told = everything.find((f) => f.id === (near ?? open));
  const fact = everything.find((f) => f.id === open);
  const shown = ring ? holding.filter((f) => reachOf(f) === ring) : holding;
  const few = everything.length <= FEW;
  const size = few ? 20 : Math.min(15, room * 0.72);

  return (
    <div className="lm-keeps lm-keeps-circles">
      <div className="lm-keeps-panel">
        <div ref={field} className="lm-keeps-field" style={{ "--lm-keeps-dot": `${size}px` } as CSSProperties} onPointerLeave={() => setNear(null)}>
          <svg viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} aria-hidden="true">
            {REACHES.map((r) => {
              const [from, to] = RINGS[r];
              const mid = (from + to) / 2;
              return <ellipse key={r} data-reach={r} data-on={ring === r || undefined} rx={rx * mid} ry={ry * mid} strokeWidth={(to - from) * ry + size + 10} />;
            })}
          </svg>
          {dots.map(({ fact: f, reach, x, y }) => (
            <button
              key={f.id}
              type="button"
              data-fact={f.id}
              data-reach={reach}
              data-always={f.always || undefined}
              data-low={y > ry * 0.5 || undefined}
              data-dim={!lit.has(f.id) || (ring && ring !== reach) || undefined}
              data-ref={refOf(f)}
              aria-pressed={open === f.id}
              aria-label={f.line}
              style={{ "--lm-keeps-x": `${x}px`, "--lm-keeps-y": `${y}px` } as CSSProperties}
              onPointerEnter={() => setNear(f.id)}
              onFocus={() => setNear(f.id)}
              onBlur={() => setNear(null)}
              onClick={() => setOpen(f.id)}
            >
              {few ? <span dir="auto">{f.line}</span> : null}
            </button>
          ))}
          <div className="lm-keeps-middle" style={{ inlineSize: rx * 0.86, maxBlockSize: ry * 0.8 }}>
            {told ? (
              <>
                <p dir="auto">{told.line}</p>
                <small>{[originOf(told), whoFinds(told, spaces)?.mark].filter(Boolean).join(" · ")}</small>
              </>
            ) : all.data ? (
              <>
                <b>{everything.length}</b>
                <small>{t("keeps.circles.lead")}</small>
              </>
            ) : null}
            <Waiting part={all} again={all.again} />
          </div>
        </div>
      </div>
      <div className="lm-keeps-panel lm-keeps-side">
        <header>
          <Find typed={typed} onType={setTyped} label={t("athena.find")} space={CORE} />
          <div className="lm-keeps-legend" role="group" aria-label={t("keeps.reach")}>
            {REACHES.map((r) => (
              <button key={r} type="button" data-reach={r} aria-pressed={ring === r} onClick={() => (setOpen(null), setRing(ring === r ? null : r))}>
                <i aria-hidden="true" />
                {t(`keeps.reach.${r}`)}
                <small>{holding.filter((f) => reachOf(f) === r).length}</small>
              </button>
            ))}
          </div>
        </header>
        <div className="lm-keeps-scroll">
          {fact ? (
            <Opened key={fact.id} fact={fact} onDone={() => setOpen(null)} />
          ) : (
            <>
              {all.data && !shown.length ? (
                <p className="lm-ath-quiet" role="status">
                  {t(words || ring ? "athena.find.none" : "athena.you.none")}
                </p>
              ) : null}
              <Things key={`${ring}${words}`} facts={shown} label={t("athena.you")} />
              <SaidWith space={CORE} words={words} />
              {ring || words ? null : <OfYou />}
            </>
          )}
        </div>
        <Teach />
      </div>
    </div>
  );
}
