// The two threads that are one (braid.ts), as large as the picture they are in.

import { useMemo } from "react";
import { braidOf } from "./braid";

export function Woven({ w, h, turns, begins }: { w: number; h: number; turns: number; begins?: number }) {
  const { lays } = useMemo(() => braidOf(w, h, turns, begins), [w, h, turns, begins]);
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
    </>
  );
}
