// The board (ADR NEXT-sp): a loom. Every way hangs from the line as ten threads, and as many of them are lit as tenths
// of it are left; every computer is a thread across. Where a computer can use a way there is a ring, and where it uses
// it now a knot of light with the model it thinks with. A crossing opens its way, with that computer pointed at.

import { type CSSProperties, useState } from "react";
import type { UsageWay } from "../../../lib/contract";
import { nameOf } from "../../around/words";
import { t } from "../../locale/t";
import { leftOf, limited } from "./model";
import { Door, Foot, type FaceProps, HeadLine, Monitoring, useGoing, WayMark } from "./parts";
import { frameOf } from "../../home/poses";
import { calledOf, figureOf, heardWord, hereName, resetWord, sayWay } from "./words";

/** The line lies here, as a share of the window: over it the names of the ways, under it the computers. */
const LINE = 0.375;
/** The names, figures and times over it need so much, px, however low the window is. */
const OVER = 286;
/** Larger letters push it down: so many px for letters twice the size. */
const PUSHED = 160;
/** A way wants so much room, px, and takes no more than that; the rest wait behind "more". */
const LEAST = 112;
const MOST = 230;
/** Between two computers, px. */
const APART = 118;
const NEAR = 50;
/** The threads of one way, and px between two of them. */
const THREADS = 10;
const GAP = 4.4;

export default function Three() {
  return <Monitoring name="board" Face={Board} />;
}

function Board({ across, computers, now, w, h, grown, head, foot, mirror }: FaceProps) {
  const [page, setPage] = useState(0);
  const [low, setLow] = useState(0);
  const going = useGoing();
  const edge = Math.max(28, w * 0.05);
  const names = Math.max(170, w * 0.15);
  const { dock } = frameOf(h);
  const ly = Math.round(Math.max(OVER, h * LINE) + (grown - 1) * PUSHED + head);
  const bottom = h - dock - 52 * grown - foot;

  const all = across.ways;
  const room = w - 2 * edge - names;
  const fits = Math.max(1, Math.floor(room / (LEAST * (0.5 + grown / 2))));
  const pages = Math.max(1, Math.ceil(all.length / fits));
  const shown = all.slice((page % pages) * fits, (page % pages) * fits + fits);
  const each = Math.min(MOST, room / Math.max(1, shown.length));
  // with few ways the whole of it stands in the middle
  const left = Math.max(edge, (w - names - each * shown.length) / 2);
  const mid = (i: number) => left + names + each * (i + 0.5);

  const rows = Math.max(1, Math.floor((bottom - ly - 30) / (NEAR * (0.5 + grown / 2))));
  const parts = Math.max(1, Math.ceil(computers.length / rows));
  const there = computers.slice((low % parts) * rows, (low % parts) * rows + rows);
  // "more computers" stands over the first of them
  const down = parts > 1 ? 18 * grown : 0;
  const step = Math.min(APART, (bottom - ly - 30 - down) / Math.max(1, there.length));
  const y = (k: number) => ly + 14 + down + step * (k + 0.5);
  const end = y(there.length - 1) + step * 0.5;
  const px = (x: number) => (mirror ? w - x : x);

  return (
    <div className="lm-pp-monitoring__board" style={{ "--lm-ly": `${ly}px` } as CSSProperties}>
      <HeadLine across={across} now={now} />
      <svg className="lm-pp-monitoring__loom" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <defs>
          {["warp", "warp-low"].map((id) => (
            <linearGradient key={id} id={`lm-pp-monitoring-${id}`} data-room={id === "warp" ? undefined : "low"} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={ly} y2={end}>
              <stop className="lm-pp-monitoring__s0" offset="0" />
              <stop className="lm-pp-monitoring__s1" offset="0.3" />
              <stop className="lm-pp-monitoring__s3" offset="1" />
            </linearGradient>
          ))}
        </defs>
        {shown.map((way, i) => (
          <Warp key={way.id} way={way} x={px(mid(i))} from={ly} to={end} now={now} i={i} mirror={mirror} />
        ))}
        {there.map((c, k) => {
          const lit = c.online ? c.uses.map((u) => shown.indexOf(u.way)).filter((i) => i >= 0) : [];
          const start = left + names - 14;
          return (
            <g key={c.id}>
              <path className="lm-pp-monitoring__weft" data-dots={c.online ? undefined : ""} d={`M${px(start)} ${y(k)}H${px(mid(shown.length - 1) + each * 0.5)}`} />
              {lit.length ? <path className="lm-pp-monitoring__weft" data-lit="" pathLength="100" d={`M${px(start)} ${y(k)}H${px(mid(Math.max(...lit)))}`} /> : null}
            </g>
          );
        })}
      </svg>
      <i className="lm-pp-monitoring__line" aria-hidden="true" />

      <ul className="lm-pp-monitoring__heads" aria-label={t("pp.monitoring.ways")} style={{ insetInlineStart: left + names, gridTemplateColumns: `repeat(${shown.length}, ${each}px)` }}>
        {shown.map((way) => {
          const { figure, of } = figureOf(way, now);
          return (
            <li key={way.id} data-room={way.room}>
              <Door to={{ kind: "way", id: way.id }} door={`way:${way.id}`} className="lm-pp-monitoring__headway" label={t("pp.monitoring.open", { way: nameOf(way), how: sayWay(way, now) })}>
                <span className="lm-pp-monitoring__called" dir="auto">
                  <WayMark way={way} />
                  {calledOf(way).name}
                  {way.name ? <small dir="auto">{way.name}</small> : null}
                </span>
                <span className="lm-pp-monitoring__much">
                  <b>{figure}</b>
                  <span>{of}</span>
                </span>
                <span>{resetWord(way, now) || "\u00a0"}</span>
              </Door>
            </li>
          );
        })}
      </ul>

      <ul className="lm-pp-monitoring__wefts" aria-label={t("pp.monitoring.computers")}>
        {there.map((c, k) => {
          const name = c.name || t("pp.monitoring.this");
          const said = !c.online ? heardWord(c.has[0]?.on.find((o) => o.peer_id === c.id)?.said, now) : c.silent ? t("pp.monitoring.silent") : !c.id && going ? going : c.uses.length ? "" : t("pp.monitoring.rests");
          return (
            <li key={c.id} data-off={c.online ? undefined : ""}>
              <div style={{ insetInlineStart: left, inlineSize: names - 30, insetBlockStart: y(k) }}>
                <b dir={c.id ? "auto" : undefined}>{c.id ? name : hereName(name)}</b>
                <span dir="auto">{said}</span>
              </div>
              {shown.map((way, i) => {
                const on = way.on.find((o) => (o.peer_id ?? "") === c.id);
                if (!on) return null;
                const lit = on.in_use && c.online;
                return (
                  <Door
                    key={way.id}
                    to={{ kind: "way", id: way.id, computer: c.id }}
                    door={`cross:${way.id}/${c.id}`}
                    className="lm-pp-monitoring__cross"
                    data-lit={lit ? "" : undefined}
                    data-room={way.room}
                    style={{ insetInlineStart: mid(i) - each / 2 + 4, inlineSize: each - 8, insetBlockStart: y(k) }}
                    label={t("pp.monitoring.board.cross", { way: nameOf(way), name, how: t(lit ? "pp.monitoring.board.lit" : "pp.monitoring.board.idle") })}
                  >
                    <i />
                    {lit ? <span dir="auto">{on.model ?? t("pp.monitoring.board.lit")}</span> : null}
                  </Door>
                );
              })}
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <button type="button" className="lm-pp-monitoring__link lm-pp-monitoring__turn" onClick={() => setPage(page + 1)}>
          {t("pp.monitoring.more", { n: all.length - shown.length })}
        </button>
      ) : null}
      {parts > 1 ? (
        <button type="button" className="lm-pp-monitoring__link lm-pp-monitoring__turn" data-low="" style={{ insetInlineStart: left }} onClick={() => setLow(low + 1)}>
          {t("pp.monitoring.more.computers", { n: computers.length - there.length })}
        </button>
      ) : null}
      <Foot across={across} now={now} />
    </div>
  );
}

/** The threads of a way. Nothing known: dots. No end to it: all of them lit, and they fan out. */
function Warp({ way, x, from, to, now, i, mirror }: { way: UsageWay; x: number; from: number; to: number; now: number; i: number; mirror: boolean }) {
  const left = leftOf(way, now);
  const free = !limited(way);
  const full = free ? THREADS : left === null ? 0 : Math.ceil(left * THREADS - 0.05);
  return (
    <g className="lm-pp-monitoring__warp" data-room={way.room} style={{ "--lm-i": i } as CSSProperties}>
      {Array.from({ length: THREADS }, (_, n) => {
        const off = (n - (THREADS - 1) / 2) * GAP * (mirror ? -1 : 1);
        const wide = way.kind === "local" ? 2.1 : 1;
        return <path key={n} data-full={n < full ? "" : undefined} data-dots={left === null && !free ? "" : undefined} d={`M${x + off} ${from}C${x + off} ${from + 30} ${x + off * wide} ${from + 30} ${x + off * wide} ${from + 60}V${to}`} />;
      })}
    </g>
  );
}
