// The lines that say what is in line with what, while something is dragged. On the screen, so that they stay fine.

import type { RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import { toScreen } from "../../canvas/camera";
import { useCarry, type CarryStore } from "./carry";

export function Guides({ store, canvas }: { store: CarryStore; canvas: RefObject<CanvasApi | null> }) {
  const carry = useCarry(store);
  const c = canvas.current;
  if (!carry?.guides.length || !c) return null;
  return (
    <>
      {carry.guides.map((g) => {
        const on = (along: number) => toScreen(c.camera(), c.view(), g.axis === "x" ? { x: g.at, y: along } : { x: along, y: g.at });
        const [from, to] = [on(g.from), on(g.to)];
        return <i key={g.axis} className="lm-lm-guide" aria-hidden style={{ left: 0, transform: `translate(${Math.round(Math.min(from.x, to.x))}px, ${Math.round(from.y)}px)`, width: g.axis === "x" ? 1 : Math.abs(to.x - from.x), height: g.axis === "y" ? 1 : to.y - from.y }} />;
      })}
    </>
  );
}
