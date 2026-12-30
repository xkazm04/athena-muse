import type { CSSProperties } from "react";
import { underOf } from "../../round";
import { sample, spread } from "./review";
import type { Room } from "./Proposal";
import { w } from "./words";

/** On arrival name the next forks. The wheel takes over with individual canvas labels. */
export function Branch({ room, id, choose, hue }: { room: Room; id: string; choose: (id: string) => void; hue: number }) {
  const { top, bottom, left, right, cx, cy, ring, spot } = room;
  const children = sample(ring.kids.get(id) ?? [], Math.min(14, 2 * Math.floor((bottom - top - 50) / 56)));
  // Divide at the visible fork. The tree's middle may be off screen.
  const sorted = children.map(k => spot(k).x).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const split = sorted[mid] ?? cx;
  const contour = [...ring.seats.keys()].map(spot).filter(p => p.x > left && p.x < right);
  const labels = children.map(k => {
    const p = spot(k);
    const side = children.length > 1 ? p.x < split : p.x < cx;
    return { k, p, side, y: cy + (p.y - cy) * 1.3, n: underOf(ring, k).length - 1 };
  });
  const marks = [true, false].flatMap(side => {
    const row = labels.filter(l => l.side === side);
    return spread(row, top + 71, bottom - 24, Math.min(56, (bottom - top - 96) / Math.max(1, row.length - 1)));
  });
  const placed = marks.map(mark => {
    const { side, y, p } = mark;
    const edge = contour.reduce((x, dot) => {
      if (Math.abs(dot.y - y) > 30) return x;
      return side ? Math.min(x, dot.x) : Math.max(x, dot.x);
    }, p.x);
    const x = side ? Math.max(left + 315, edge - 63) : Math.min(right - 315, edge + 63);
    return { ...mark, x };
  });
  return <div data-area-hue="" className="forks" style={{ "--lm-hue": hue } as CSSProperties}>
    <svg aria-hidden="true" className="lm-above-leads">
      {placed.map(({ k, p, x, y, side }) => <line key={k} x1={p.x} y1={p.y} x2={x + (side ? 9 : -9)} y2={y} />)}
    </svg>
    {placed.map(({ k, x, y, n, side }) => <button key={k} className="fork" type="button" onClick={() => choose(k)}
      style={{
        left: x, top: y, textAlign: side ? "right" : "left", maxWidth: (side ? x - left : right - x) - 16,
        transform: side ? "translate(-100%, -50%)" : "translateY(-50%)"
      }}>
      {ring.places.get(k)!.name}
      {n > 0 && <small aria-label={w.places(n)}> {n}</small>}
    </button>)}
  </div>;
}
