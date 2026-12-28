// A vessel of light (shapes.ts): what is left of a way, seen from afar.

import { useId } from "react";
import type { UsageWay } from "../../../lib/contract";
import { leftOf } from "./model";
import { BOX, drawVessel, type Shape, shapeOf } from "./shapes";
import { figureOf } from "./words";

export function Vessel({ way, now }: { way: UsageWay; now: number }) {
  const shape = shapeOf(way);
  return <Turned shape={shape} left={shape === "open" ? 1 : leftOf(way, now)} room={way.room} />;
}

/** `left`: a share; null when it is not known, and before there is one. */
export function Turned({ shape, left, room }: { shape: Shape; left: number | null; room: UsageWay["room"] }) {
  const id = useId().replace(/[^\w-]/g, "");
  const d = drawVessel(shape, left);
  return (
    <svg className="lm-pp-monitoring__vessel" data-shape={shape} data-room={room} viewBox={`0 0 ${BOX.w} ${BOX.h}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <defs>
        {/* turned out of lines, lit from the upper left */}
        <linearGradient id={`${id}-lit`} x1="0" x2="1">
          <stop className="lm-pp-monitoring__s1" offset="0" />
          <stop className="lm-pp-monitoring__s0" offset="0.16" />
          <stop className="lm-pp-monitoring__s2" offset="0.56" />
          <stop className="lm-pp-monitoring__s1" offset="0.9" />
          <stop className="lm-pp-monitoring__s2" offset="1" />
        </linearGradient>
        <radialGradient id={`${id}-in`} cx="0.42" cy="0.2" r="0.85">
          <stop className="lm-pp-monitoring__in1" offset="0" />
          <stop className="lm-pp-monitoring__in0" offset="1" />
        </radialGradient>
      </defs>
      <g className="lm-pp-monitoring__bare">
        <path data-far="" d={d.bareFar} />
        <path d={d.bare} />
        <path data-edge="" d={d.edge} />
      </g>
      {d.body ? <path className="lm-pp-monitoring__body" d={d.body} fill={`url(#${id}-in)`} /> : null}
      <g className="lm-pp-monitoring__full" stroke={`url(#${id}-lit)`}>
        <path data-far="" d={d.fullFar} />
        <path d={d.full} />
      </g>
      {d.level && shape !== "open" ? <ellipse className="lm-pp-monitoring__level" cx="60" cy={d.level.y} rx={d.level.rx} ry={d.level.ry} /> : null}
      {d.marks ? <path className="lm-pp-monitoring__marks" d={d.marks} /> : null}
    </svg>
  );
}

/** The same beside the picture of its use, with its figure. */
export function VesselFigure({ way, now }: { way: UsageWay; now: number }) {
  const { figure, of } = figureOf(way, now);
  return (
    <div className="lm-pp-monitoring__figure" data-room={way.room}>
      <p>
        <b>{figure}</b> <span>{of}</span>
      </p>
      <Vessel way={way} now={now} />
    </div>
  );
}
