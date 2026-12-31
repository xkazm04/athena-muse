// The two of them as a desk (ADR 0228): how she writes is one shape with four corners to pull, and what she would say changes
// while it is pulled. Beside it stand what they agreed on, what she calls the person and what waits for a signature, each on
// a panel of its own.

import { type KeyboardEvent, type PointerEvent, useRef } from "react";
import { TONE_DIAL_MAX, type WritingTone } from "../../../../../lib/contract";
import { t } from "../../../../locale/t";
import { type DialKey, DIALS, reply, toneName } from "../../../../setup/tone";
import { Refusal } from "../../../parts";
import { Always } from "../../facts";
import { Teach, Waiting } from "../../kit";
import type { At } from "../../scenes/draw";
import { useAgreed, useManner } from "./how";
import { Asks, Calls, KeptWays, Styles } from "./parts";

export function Desk() {
  const { ready, d, move, wear, why } = useManner();
  const { facts, agreed } = useAgreed();
  return (
    <div className="lm-ath-boards" data-of="desk">
      <section className="lm-ath-board lm-ath-voice" data-ref={t("athena.us.how")}>
        {ready ? (
          <>
            <header>
              <h3>{toneName(d)}</h3>
              <Styles d={d} onWear={wear} />
            </header>
            <Shape d={d} onMove={move} />
            <figure>
              <figcaption>{t("athena.us.when", { situation: t("setup.tone.situation") })}</figcaption>
              <blockquote aria-live="polite">{reply(d)}</blockquote>
            </figure>
            <Refusal text={why} />
          </>
        ) : (
          <Waiting part={{ data: null, problem: "" }} />
        )}
      </section>
      <section className="lm-ath-board" data-yours="">
        <header>
          <h3>{t("athena.agreed")}</h3>
          <Teach most={2} />
        </header>
        <div className="lm-ath-scroll">
          {facts.data ? <Always standing={agreed} room={facts.data.room} none={t("athena.agreed.none")} /> : null}
          <Waiting part={facts} />
          <KeptWays />
        </div>
      </section>
      <section className="lm-ath-board">
        <Calls />
      </section>
      <section className="lm-ath-board">
        <div className="lm-ath-scroll">
          <Asks />
        </div>
      </section>
    </div>
  );
}

/** Where each corner is pulled to: up, to the end, down, to the beginning. */
const WAYS: Record<DialKey, At> = { warmth: [0, -1], challenge: [1, 0], brevity: [0, 1], initiative: [-1, 0] };
const ROUND: readonly DialKey[] = ["warmth", "challenge", "brevity", "initiative"];
const R = 100;
const far = (n: number) => 24 + (n / TONE_DIAL_MAX) * (R - 24);

/** How she writes, as one shape: each corner is one of the four, the farther out the more of it. */
function Shape({ d, onMove }: { d: WritingTone; onMove: (k: DialKey, to: number) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const held = useRef<DialKey | null>(null);
  const at = (k: DialKey, r: number): At => [WAYS[k][0] * r, WAYS[k][1] * r];
  const pull = (e: PointerEvent) => {
    const k = held.current;
    const box = svg.current?.getBoundingClientRect();
    if (!k || !box?.width) return;
    const by = 260 / box.width;
    const x = (e.clientX - box.left - box.width / 2) * by;
    const y = (e.clientY - box.top - box.height / 2) * by;
    const out = x * WAYS[k][0] + y * WAYS[k][1];
    onMove(k, Math.max(0, Math.min(TONE_DIAL_MAX, Math.round(((out - 24) / (R - 24)) * TONE_DIAL_MAX))));
  };
  const keys = (k: DialKey) => (e: KeyboardEvent) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    onMove(k, Math.max(0, Math.min(TONE_DIAL_MAX, d[k] + by)));
  };
  const corners = ROUND.map((k) => at(k, far(d[k])));
  // round between the corners, so it is one shape and not a kite
  const body = corners.map(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % 4]!;
    const [a, b] = [0.62, 0.62];
    return `${i ? "" : `M${x} ${y}`}C${x + nx * a * 0.9} ${y + ny * a * 0.9} ${nx + x * b * 0.9} ${ny + y * b * 0.9} ${nx} ${ny}`;
  });
  return (
    <div className="lm-ath-shaped" onPointerMove={pull} onPointerUp={() => (held.current = null)} onPointerCancel={() => (held.current = null)}>
      <svg ref={svg} viewBox="-130 -130 260 260">
        {Array.from({ length: TONE_DIAL_MAX + 1 }, (_, n) => (
          <circle key={n} className="lm-ath-shaped__ring" r={far(n)} />
        ))}
        <path className="lm-ath-shaped__cross" d={`M0 ${-R}V${R}M${-R} 0H${R}`} />
        <path className="lm-ath-shaped__body" d={`${body.join("")}Z`} />
        {ROUND.map((k) => {
          const dial = DIALS.find((one) => one.k === k)!;
          const [x, y] = at(k, far(d[k]));
          return (
            <g
              key={k}
              role="slider"
              tabIndex={0}
              className="lm-ath-shaped__hold"
              aria-label={t(dial.label)}
              aria-valuemin={0}
              aria-valuemax={TONE_DIAL_MAX}
              aria-valuenow={d[k]}
              aria-valuetext={t(dial.words[d[k]]!)}
              transform={`translate(${x} ${y})`}
              onKeyDown={keys(k)}
              onPointerDown={(e) => {
                held.current = k;
                (e.currentTarget as Element).parentElement?.parentElement?.setPointerCapture?.(e.pointerId);
              }}
            >
              <circle r="17" />
              <circle r="8" />
            </g>
          );
        })}
      </svg>
      {ROUND.map((k) => {
        const dial = DIALS.find((one) => one.k === k)!;
        return (
          <p key={k} data-way={k}>
            <small>{t(dial.label)}</small>
            <b>{t(dial.words[d[k]]!)}</b>
          </p>
        );
      })}
    </div>
  );
}
