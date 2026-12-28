// Vessels (ADR NEXT-sp): everything she can think with stands on the line as a vessel of light, as full as it has
// room. A plan is a jar, a key a measuring glass, a model of the person's own a spring. What flows out of one flows
// through the line to the computer that uses it, so one look says what runs where and what is nearly empty.

import { type CSSProperties, useState } from "react";
import { nameOf } from "../../around/words";
import { t } from "../../locale/t";
import { apart, between, type Computer, lit } from "./model";
import { Door, Foot, type FaceProps, HeadLine, Monitoring, useGoing, WayMark } from "./parts";
import { strands } from "./shapes";
import { Vessel } from "./Vessel";
import { calledOf, figureOf, heardWord, hereName, resetWord, sayWay } from "./words";

/** The line lies here, as a share of the window; between it and the computers there is room for what flows. */
const LINE = 0.585;
const FLOWS = 0.118;
/** A computer with its name and what it thinks with is so high, px: its light, and the two rows of words. */
const NODE = { dot: 20, words: 42 };
const AIR = 12;
/** A third larger letters want this part of a third more room. */
const WIDER = 0.2;
/** A vessel wants so much room beside it, px; those that have none wait behind "more". */
const LEAST = 136;
const MOST = 212;
/** "More" stands behind the last of them and has so much of the row, px. */
const MORE = 96;

export default function One() {
  return <Monitoring name="vessels" Face={Vessels} />;
}

function Vessels({ across, computers, now, w, h, grown, top, bottom, mirror }: FaceProps) {
  const edge = Math.max(28, w * 0.04);
  const room = w - 2 * edge;
  const fits = Math.max(1, Math.floor(room / (LEAST * (1 + (grown - 1) * WIDER))));
  const [page, setPage] = useState(0);
  const ways = across.ways;
  const pages = Math.ceil(ways.length / fits);
  const shown = ways.length <= fits ? ways : ways.slice((page % pages) * fits, (page % pages) * fits + fits);
  const more = pages > 1 ? MORE * grown : 0;
  const each = Math.min(MOST, (room - more) / Math.max(1, shown.length));
  const left = (w - more - each * shown.length) / 2;
  const flows = Math.round(h * FLOWS);
  const ly = Math.round(Math.min(h * LINE, bottom - AIR - NODE.dot - NODE.words * grown - flows));
  const mid = (i: number) => left + each * (i + 0.5);

  // each computer stands under the ways it uses, and one that uses none where there is most room
  const wants = computers.map((c) => {
    const at = c.uses.map((u) => shown.indexOf(u.way)).filter((i) => i >= 0);
    return at.length ? at.reduce((a, i) => a + mid(i), 0) / at.length : null;
  });
  const [from, to] = [edge + 110, w - edge - 110];
  const busy = apart(wants.filter((x) => x !== null), Math.min(240, room / Math.max(1, computers.length)), from, to);
  const idle = between(busy, computers.length - busy.length, from, to);
  const spots = wants.map((x) => (x === null ? idle.shift()! : busy.shift()!));
  const px = (x: number) => (mirror ? w - x : x);

  return (
    <div className="lm-pp-monitoring__vessels" style={{ "--lm-ly": `${ly}px`, "--lm-flows": `${flows}px`, "--lm-top": `${top + AIR}px` } as CSSProperties}>
      <HeadLine across={across} now={now} />
      <i className="lm-pp-monitoring__line" aria-hidden="true" />
      <svg className="lm-pp-monitoring__flows" viewBox={`0 0 ${w} ${flows}`} aria-hidden="true">
        {computers.flatMap((c, k) =>
          c.uses.map(({ way }) => {
            const i = shown.indexOf(way);
            if (i < 0 || !c.online) return null;
            return (
              <g key={`${c.id}/${way.id}`} data-room={way.room} style={{ "--lm-i": i } as CSSProperties}>
                {strands(px(mid(i)), 0, px(spots[k]!), flows - 8).map((d, n) => (
                  <path key={n} d={d} pathLength="100" />
                ))}
              </g>
            );
          }),
        )}
      </svg>
      <ul className="lm-pp-monitoring__row" aria-label={t("pp.monitoring.ways")} style={{ insetInlineStart: left, "--lm-each": `${each}px` } as CSSProperties}>
        {shown.map((way, i) => {
          const { figure, of } = figureOf(way, now);
          return (
            <li key={way.id} data-room={way.room} data-lit={lit(way) ? "" : undefined} style={{ "--lm-i": i } as CSSProperties}>
              <Door to={{ kind: "way", id: way.id }} door={`way:${way.id}`} className="lm-pp-monitoring__stands" label={t("pp.monitoring.open", { way: nameOf(way), how: sayWay(way, now) })}>
                <span className="lm-pp-monitoring__called" dir="auto">
                  <WayMark way={way} />
                  {calledOf(way).name}
                  {way.name ? <small dir="auto">{way.name}</small> : null}
                </span>
                <span className="lm-pp-monitoring__much">
                  <b>{figure}</b>
                  <span>{of}</span>
                </span>
                <Vessel way={way} now={now} />
                <span className="lm-pp-monitoring__under">{resetWord(way, now)}</span>
              </Door>
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <button type="button" className="lm-pp-monitoring__link lm-pp-monitoring__turn" style={{ insetInlineEnd: edge }} onClick={() => setPage(page + 1)}>
          {t("pp.monitoring.more", { n: ways.length - shown.length })}
        </button>
      ) : null}
      <ul className="lm-pp-monitoring__computers" aria-label={t("pp.monitoring.computers")}>
        {computers.map((c, k) => (
          <Node key={c.id} of={c} at={spots[k]!} now={now} />
        ))}
      </ul>
      <Foot across={across} now={now} />
    </div>
  );
}

function Node({ of, at, now }: { of: Computer; at: number; now: number }) {
  const going = useGoing();
  const name = of.name || t("pp.monitoring.this");
  const models = [...new Set(of.uses.map((u) => u.on.model ?? nameOf(u.way)))].join(" · ");
  return (
    <li data-lit={of.online && of.uses.length ? "" : undefined} style={{ insetInlineStart: at }}>
      <i className="lm-pp-monitoring__dot" data-lit={of.online && of.uses.length ? "" : undefined} aria-hidden="true" />
      <b dir={of.id ? "auto" : undefined}>{of.id ? name : hereName(name)}</b>
      <span dir="auto">{!of.online ? heardWord(of.has[0]?.on.find((o) => o.peer_id === of.id)?.said, now) : of.silent ? t("pp.monitoring.silent") : models || t("pp.monitoring.rests")}</span>
      {!of.id && going ? <span className="lm-pp-monitoring__busy">{going}</span> : null}
    </li>
  );
}
