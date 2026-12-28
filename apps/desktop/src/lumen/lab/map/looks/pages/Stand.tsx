// What stands on what, always to be seen: a line goes down from a thing along all that rests on it, with a tick at each. From a
// headline it is a rule over the columns first. Read from where things stand, so it follows them when somebody moves one.

import { memo } from "react";
import type { GroundProps } from "../../look";
import type { Box } from "../../../../canvas/types";
import { NOTCH } from "./layout";

/** From the top of a card to the middle of its first line. */
export const FIRST = 23;
const TICK = 11;
/** How far from the cards the line goes down. */
const OFF = 5;

export const Stand = memo(function Stand({ scene, at }: Omit<GroundProps, "quiet">) {
  const box = (id: string) => at.boxes.get(id);
  return (
    <svg className="lm-pg-stand" width={1} height={1} aria-hidden>
      {scene.areas.map((a) => {
        let fine = "";
        let strong = "";
        for (const id of a.things) {
          const [own, kids] = [box(id), scene.hangs.get(id) ?? []];
          if (!own || !kids.length) continue;
          const head = scene.things.get(id)!.tier === 0;
          const runs = new Map<number, Box[]>();
          for (const k of kids) {
            const b = box(k);
            if (b) runs.set(b.x, [...(runs.get(b.x) ?? []), b]);
          }
          const from = own.y + own.h + (head ? 8 : 0);
          if (head) {
            const right = Math.max(own.x + own.w, ...[...runs.values()].flat().map((b) => b.x + b.w));
            strong += `M${own.x + NOTCH - OFF} ${from}H${right}`;
          }
          for (const [at, run] of runs) {
            const x = at - OFF;
            const beside = !head && at > own.x + own.w;
            if (beside) {
              fine += `M${own.x + own.w} ${own.y + FIRST}H${x}`;
            }
            const last = Math.max(...run.map((b) => b.y)) + FIRST;
            fine += `M${x} ${beside ? own.y + FIRST : from}V${last}`;
            for (const b of run) fine += `M${x} ${b.y + FIRST}h${TICK}`;
          }
        }
        return (
          <g key={a.id} data-hue="" style={{ "--lm-hue": a.hue } as React.CSSProperties}>
            <path className="lm-pg-fine" d={fine} />
            <path className="lm-pg-strong" d={strong} />
          </g>
        );
      })}
    </svg>
  );
});
