// What stands on what, always to be seen: a line goes down from a thing along all that rests on it, with a tick at each. From a
// headline it is a rule over the columns first. Read from where things stand, so it follows them when somebody moves one.

import { memo } from "react";
import type { GroundProps } from "../../look";
import type { Box } from "../../../../canvas/types";
import { COL, FIRST, NOTCH, WALL } from "./layout";
import { wayOf } from "./Ties";

const TICK = 11;
/** How far from the cards the line goes down. */
const OFF = 5;

export const Stand = memo(function Stand({ scene, at }: Omit<GroundProps, "quiet">) {
  const box = (id: string) => at.boxes.get(id);
  const rows = [...at.areas.values()].flatMap((p) => [p.box.y - WALL / 2, p.box.y + p.box.h + WALL / 2]);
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
            if (!b) continue;
            // under it in a run, or beside it in the next columns; else somebody put it there, and it has a way of its own
            const under = b.y >= own.y + own.h && b.x >= own.x - 1 && b.x < own.x + Math.max(own.w, head ? kids.length * COL : 0);
            const beside = !head && b.x > own.x + own.w && b.y >= own.y - 1 && b.x - own.x < kids.length * COL + COL;
            if (!under && !beside) {
              if (head) strong += wayOf(own, b, rows, []);
              else fine += wayOf(own, b, rows, []);
              continue;
            }
            runs.set(b.x, [...(runs.get(b.x) ?? []), b]);
          }
          const from = own.y + own.h + (head ? 8 : 0);
          if (head && runs.size) {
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
