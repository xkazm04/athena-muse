// The two threads that are one (draw.ts), as large as the picture they are in, and a light where something holds them.

import { type RefObject, useLayoutEffect, useMemo, useState } from "react";
import { braidOf } from "./draw";

interface Box {
  w: number;
  h: number;
}
/** How large the picture is, in px: it is drawn for that size, not stretched to it. */
export function useBox(ref: RefObject<Element>, first: Box): Box {
  const [box, setBox] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (w && h) setBox((had) => (had.w === w && had.h === h ? had : { w, h }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const sees = new ResizeObserver(read);
    sees.observe(el);
    return () => sees.disconnect();
  }, [ref]);
  return box;
}

/** The two threads, and a light where something holds them. */
export function Woven({ w, h, turns, held, begins }: Box & { turns: number; held: number; begins?: number }) {
  const { lays, knots } = useMemo(() => braidOf(w, h, turns, begins), [w, h, turns, begins]);
  return (
    <>
      {lays.map((lay, i) => (
        <g key={i} className="lm-ath-hair" data-whose={lay.whose}>
          {lay.over ? <path className="lm-ath-hair__over" d={lay.over} /> : null}
          {lay.hairs.map((d, k) => (
            <path key={k} d={d} style={{ opacity: 0.35 + 0.65 * (1 - Math.abs(k - (lay.hairs.length - 1) / 2) / lay.hairs.length) }} />
          ))}
        </g>
      ))}
      <g className="lm-ath-lights">
        {knots.slice(0, held).map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="10" />
            <circle cx={x} cy={y} r="3" />
          </g>
        ))}
      </g>
    </>
  );
}
