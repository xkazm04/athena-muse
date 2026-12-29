// The lines of the map. A branch is one lit line that runs under the name it leads to, and round it as many fine ones as
// decisions hang on it: they leave the middle side by side and close where the name begins; further out they open and close
// again, as a feather does. Pure.

import type { Spot } from "../../canvas/types";
import { LINE, badgeOf, type Root, type WordsSize } from "./arrange";
import { HEART, type Twig } from "./tree";

const n = (v: number) => v.toFixed(1);
/** At most so many fine lines round a branch: an area's, and any other's. */
const STRANDS = { area: 22, other: 9 };
/** From a line's end to the name. */
const NEAR = 6;

export interface Stood extends Spot {
  size: WordsSize;
  twig: Twig;
}
interface Ways {
  strands: string;
  line: string;
}

/** `up`: what it hangs on. `more`: there is a number at that one's end, and `forks` whether anything else hangs there now.
 *  `thick`: how much heavier lines are drawn from far away. */
export function branchOf(to: Stood, up: Stood, root: Root | undefined, { more, forks }: { more: boolean; forks: boolean }, thick: number): Ways {
  const side = to.twig.side;
  const room = badgeOf(up.size, more);
  const area = up.twig.id === HEART;
  const y1 = to.y + to.size.th + LINE;
  const x1 = side > 0 ? to.x - NEAR : to.x + to.size.w + NEAR;
  const end = side > 0 ? to.x + to.size.tw : to.x + to.size.w - to.size.tw;
  let [a, b, c]: Spot[] = [];
  let begin: number | null = null;
  if (area && root?.rise) {
    const at = { x: root.x, y: root.rise * (up.size.h / 2 + 1) + up.y + up.size.h / 2 };
    [a, b, c] = [at, { x: at.x + (x1 - at.x) * 0.02, y: at.y + (y1 - at.y) * 0.62 }, { x: at.x + (x1 - at.x) * 0.34, y: y1 }];
  } else if (area) {
    const [x, y] = [side * (up.size.w / 2 + 4), Math.max(-up.size.h / 4, Math.min(up.size.h / 4, y1 * 0.3))];
    [a, b, c] = [{ x, y }, { x: (x + x1) / 2, y }, { x: (x + x1) / 2, y: y1 }];
  } else {
    begin = (side > 0 ? up.x + up.size.tw : up.x + up.size.w - up.size.tw) - side;
    const x = (side > 0 ? up.x + up.size.w : up.x) + side * (more ? (forks ? room : room + 6) : 4);
    const y = up.y + up.size.th + LINE;
    [a, b, c] = [{ x, y }, { x: (x + x1) / 2, y }, { x: (x + x1) / 2, y: y1 }];
  }
  const [p, q, r] = [a!, b!, c!];
  const line = `M${begin === null ? "" : `${n(begin)} ${n(p.y)}L`}${n(p.x)} ${n(p.y)}C${n(q.x)} ${n(q.y)},${n(r.x)} ${n(r.y)},${n(x1)} ${n(y1)}L${n(end)} ${n(y1)}`;
  const many = Math.min(area ? STRANDS.area : STRANDS.other, 1 + to.twig.below);
  const wide = area ? (root?.wide ?? 0) : Math.min(15, many * 2.3) * Math.min(1.5, thick);
  let strands = "";
  for (let i = 0; i < many && many > 1; i++) {
    const t = (i / (many - 1) - 0.5) * wide;
    if (area && root?.rise) {
      const e = t * side * -root.rise;
      strands += `M${n(p.x + t)} ${n(p.y)}C${n(q.x + t)} ${n(q.y)},${n(r.x)} ${n(r.y + e * 0.8)},${n(x1)} ${n(y1 + e * 0.07)}`;
    } else if (area) strands += `M${n(p.x)} ${n(p.y + t)}C${n(q.x)} ${n(q.y + t)},${n(r.x)} ${n(r.y + t * 0.8)},${n(x1)} ${n(y1 + t * 0.07)}`;
    else strands += `M${n(p.x)} ${n(p.y)}C${n(q.x)} ${n(q.y + t)},${n(r.x)} ${n(r.y + t)},${n(x1)} ${n(y1)}`;
  }
  return { strands, line };
}

/** A tie to something elsewhere, from the inner end of the one to the inner end of the other. */
export function tieOf(from: Stood, to: Stood): string {
  const at = ({ x, y, size, twig }: Stood) => ({ x: twig.side > 0 ? x - 8 : x + size.w + 8, y: y + size.th / 2 });
  const [a, b] = [at(from), at(to)];
  return `M${n(a.x)} ${n(a.y)}C${n(a.x * 0.55)} ${n(a.y)},${n(b.x * 0.55)} ${n(b.y)},${n(b.x)} ${n(b.y)}`;
}
