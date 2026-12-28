// The ties of what is looked at. They run in the gaps between the columns and between the pages, as a printer's rules do, and
// behind every card they do not mean. What it rests on ends in a square, what rests on it begins with a ring.

import { memo } from "react";
import type { Arrangement, GroundProps, Lit, TiesProps } from "../../look";
import type { Box } from "../../../../canvas/types";
import { WALL } from "./layout";
import { FIRST } from "./Stand";

/** How far from a card the line goes down. */
const OUT = 20;
const IN = 5;
const ROUND = 14;

/** A way of level and upright pieces with its corners taken off. */
function turned(p: readonly (readonly [number, number])[]): string {
  let d = `M${p[0]![0]} ${p[0]![1]}`;
  for (let i = 1; i < p.length; i++) {
    const [x, y] = p[i]!;
    const after = p[i + 1];
    if (!after) {
      d += `L${x} ${y}`;
      continue;
    }
    const [bx, by] = p[i - 1]!;
    const [a, b] = [Math.hypot(x - bx, y - by), Math.hypot(after[0] - x, after[1] - y)];
    const r = Math.min(ROUND, a / 2, b / 2);
    if (r < 1) continue;
    d += `L${x + ((bx - x) / a) * r} ${y + ((by - y) / a) * r}Q${x} ${y} ${x + ((after[0] - x) / b) * r} ${y + ((after[1] - y) / b) * r}`;
  }
  return d;
}

/** How much of a level or upright line runs behind cards. */
function hidden(x1: number, y1: number, x2: number, y2: number, cards: readonly Box[]): number {
  const [l, r, t, b] = [Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2)];
  let n = 0;
  for (const c of cards) if (c.x < r && l < c.x + c.w && c.y < b && t < c.y + c.h) n += Math.min(r, c.x + c.w) - Math.max(l, c.x) + Math.min(b, c.y + c.h) - Math.max(t, c.y);
  return n;
}

/** From one card to another. Straight down where one stands under the other; else out to the left, up or down the gap there, along
 *  the gap between two pages where the fewest cards stand in the way, and in from the left. */
export function wayOf(a: Box, b: Box, rows: readonly number[], cards: readonly Box[]): string {
  const [up, low] = a.y <= b.y ? [a, b] : [b, a];
  const down = low.x - IN;
  if (low.y >= up.y + up.h && down > up.x - 1 && down < up.x + up.w) return turned([[down, up.y + up.h], [down, low.y + FIRST], [low.x, low.y + FIRST]]);
  const [ay, by] = [a.y + FIRST, b.y + FIRST];
  const [ax, bx] = [a.x - OUT, b.x - OUT];
  if (Math.abs(ax - bx) < 60) {
    const x = Math.min(ax, bx);
    return turned([[a.x, ay], [x, ay], [x, by], [b.x, by]]);
  }
  let row = (ay + by) / 2;
  let least = Infinity;
  for (const y of rows) {
    const cost = Math.abs(y - ay) + Math.abs(y - by) + 4 * (hidden(ax, y, bx, y, cards) + hidden(ax, ay, ax, y, cards) + hidden(bx, y, bx, by, cards));
    if (cost < least) [least, row] = [cost, y];
  }
  return turned([[a.x, ay], [ax, ay], [ax, row], [bx, row], [bx, by], [b.x, by]]);
}

const rowsOf = (at: Arrangement) => [...new Set([...at.areas.values()].flatMap((p) => [p.box.y - WALL / 2, p.box.y + p.box.h + WALL / 2]))];

/** Two that do not fit are tied for all to see, looked at or not. */
export const Clashes = memo(function Clashes({ scene, at, distance }: Omit<GroundProps, "quiet">) {
  if (!scene.clashes.length) return null;
  const [rows, cards] = [rowsOf(at), [...at.boxes.values()]];
  return (
    <svg className="lm-pg-ties" width={1} height={1} data-far={distance} aria-hidden>
      {scene.clashes.map((c) => {
        const [a, b] = [at.boxes.get(c.a), at.boxes.get(c.b)];
        return a && b && <path key={c.id} className="lm-pg-tie" data-lit="clash" d={wayOf(a, b, rows, cards)} />;
      })}
    </svg>
  );
});

export function Ties({ at, of, lit, distance }: TiesProps) {
  const own = at.boxes.get(of);
  if (!own) return null;
  const rows = rowsOf(at);
  const cards = [...at.boxes.values()];
  const all = [...lit].filter(([id, how]) => id !== of && how && how !== "dim" && at.boxes.has(id));
  const rank: Record<string, number> = { by: 0, on: 1, clash: 2 };
  all.sort((x, y) => rank[x[1] as string]! - rank[y[1] as string]!);
  return (
    <svg className="lm-pg-ties" width={1} height={1} data-far={distance} aria-hidden>
      {all.map(([id, how]) => {
        const b = at.boxes.get(id)!;
        return <path key={id} className="lm-pg-tie" data-lit={how as Lit & string} d={wayOf(own, b, rows, cards)} />;
      })}
      {all.map(([id, how]) => {
        const b = at.boxes.get(id)!;
        return how === "by" ? <circle key={id} className="lm-pg-end" data-lit={how} cx={b.x - 2} cy={b.y + FIRST} r={7} /> : <rect key={id} className="lm-pg-end" data-lit={how!} x={b.x - 9} y={b.y + FIRST - 7} width={14} height={14} />;
      })}
    </svg>
  );
}
