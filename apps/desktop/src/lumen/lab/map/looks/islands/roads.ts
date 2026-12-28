// The roads: from a decision down to each one that rests on it. They run in the lanes the arrangement leaves free (plan.ts),
// down beside a column with a short way in to each card, so none ever crosses a card. The more hangs on one, the broader it is.

import type { Box } from "../../../../canvas/types";
import type { Scene } from "../../scene";
import { LANE, LEVEL, ROW } from "./plan";

const TURN = 14;

export interface Road {
  id: string;
  from: string;
  to: string;
  d: string;
  wide: 0 | 1 | 2;
}

export function roadsOf(scene: Scene, boxes: ReadonlyMap<string, Box>): Road[] {
  const out: Road[] = [];
  // where each column under one begins: the way to it runs just above
  const tops = new Map<string, number>();
  const column = (up: string, b: Box) => `${up}|${Math.round(b.x)}`;
  for (const t of scene.things.values()) {
    const b = boxes.get(t.id);
    if (b && t.under) tops.set(column(t.under, b), Math.min(b.y, tops.get(column(t.under, b)) ?? Infinity));
  }
  for (const t of scene.things.values()) {
    const [own, up] = [boxes.get(t.id), t.under ? boxes.get(t.under) : undefined];
    if (!own || !up || !t.under) continue;
    const row = scene.hangs.get(t.id)?.length ?? 0;
    const wide = t.tier === 0 ? 2 : row ? 1 : 0;
    // into the card at the height of its first line
    const y = own.y + Math.min(34, own.h / 2);
    const x = own.x - LANE / 2;
    const [sx, sy] = [up.x + LANE / 2, up.y + up.h];
    let d: string;
    if (own.y < sy + 6) {
      // somebody put it beside or over what it rests on: straight across, from side to side
      const right = own.x + own.w / 2 > up.x + up.w / 2;
      const [ax, ay] = [right ? up.x + up.w : up.x, up.y + Math.min(34, up.h / 2)];
      const ex = right ? own.x : own.x + own.w;
      const pull = Math.max(60, Math.abs(ex - ax) * 0.45) * (right ? 1 : -1);
      d = `M${ax} ${ay}C${ax + pull} ${ay} ${ex - pull} ${y} ${ex} ${y}`;
    } else if (Math.abs(x - sx) < 3) d = `M${sx} ${sy}V${y - TURN}Q${sx} ${y} ${sx + TURN} ${y}H${own.x}`;
    else {
      const top = tops.get(column(t.under, own))!;
      const by = top - (top - sy > LEVEL + 1 ? ROW : LEVEL) / 2;
      const to = x > sx ? 1 : -1;
      d = `M${sx} ${sy}V${by - TURN}Q${sx} ${by} ${sx + to * TURN} ${by}H${x - to * TURN}Q${x} ${by} ${x} ${by + TURN}V${y - TURN}Q${x} ${y} ${x + TURN} ${y}H${own.x}`;
    }
    out.push({ id: `${t.id}>${t.under}`, from: t.id, to: t.under, d, wide });
  }
  return out;
}
