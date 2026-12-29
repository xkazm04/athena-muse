// What she speaks of, seen from far away: there the names of decisions are gone, so each of these gets a mark, and the first
// few a name in letters of the window's own size, where nothing else is written.

import { useLayoutEffect, useRef, type RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import { boxToScreen } from "../../canvas/camera";
import type { Box } from "../../canvas/types";
import type { Placed } from "./arrange";
import { spotFor } from "./clear";
import { MID } from "./far";
import type { Tree } from "./tree";

/** How many are named; of the others one sees where they are. */
export const NAMES = 6;
/** Ms without a movement before they are written: a name that runs along with the camera cannot be read. */
const RESTS = 140;

interface LitProps {
  root: RefObject<HTMLElement>;
  canvas: RefObject<CanvasApi>;
  tree: Tree;
  ids: ReadonlySet<string>;
  standing: () => ReadonlyMap<string, Placed>;
  watch: (heard: () => void) => () => void;
}
export function Lit({ root, canvas, tree, ids, standing, watch }: LitProps) {
  const el = useRef<HTMLDivElement>(null);
  // an area says its name itself, from any distance
  const all = [...ids].filter((id) => tree.twigs.has(id) && !["area", "heart"].includes(tree.twigs.get(id)!.kind));
  useLayoutEffect(() => {
    let rests: ReturnType<typeof setTimeout>;
    const place = () => {
      const [on, c, page] = [el.current, canvas.current, root.current];
      if (!on || !c || !page || c.camera().z >= MID) return;
      const [at, view, camera, r] = [standing(), c.view(), c.camera(), page.getBoundingClientRect()];
      const boxOf = (e: Element): Box => {
        const b = e.getBoundingClientRect();
        return { x: b.x - r.x, y: b.y - r.y, w: b.width, h: b.height };
      };
      const spots = [...on.children].flatMap((e) => {
        const p = at.get((e as HTMLElement).dataset.lit!);
        if (!p) return [];
        const s = boxToScreen(camera, view, p);
        return [{ e: e as HTMLElement, x: s.x + s.w / 2, y: s.y + s.h / 2 }];
      });
      const taken = [...page.querySelectorAll('[data-twig]:is([data-kind="area"], [data-kind="heart"]):not([data-gone], [data-lost]) > .lm-mind-name, .lm-mind-bar:not([data-idle]), .lm-mind-small:not([data-idle])')].map(boxOf);
      taken.push(...spots.map((s) => ({ x: s.x - 5, y: s.y - 5, w: 10, h: 10 })));
      const free: Box = { x: view.insets.left + 4, y: 4, w: view.size.w - view.insets.left - view.insets.right - 8, h: view.size.h - view.insets.bottom - 8 };
      for (const { e, x, y } of spots) {
        e.style.transform = `translate(${x}px, ${y}px)`;
        const name = e.querySelector<HTMLElement>("span");
        if (!name) continue;
        const spot = spotFor({ x, y }, { w: name.offsetWidth, h: name.offsetHeight }, taken, free);
        name.hidden = !spot;
        if (!spot) continue;
        name.style.transform = `translate(${spot.x - x}px, ${spot.y - y}px)`;
        taken.push(spot);
      }
      on.dataset.on = "";
    };
    const moved = () => {
      delete el.current?.dataset.on;
      clearTimeout(rests);
      rests = setTimeout(place, RESTS);
    };
    moved();
    const off = watch(moved);
    return () => {
      off();
      clearTimeout(rests);
    };
  });
  if (!all.length) return null;
  return (
    <div ref={el} className="lm-mind-lit" aria-hidden="true">
      {all.map((id, i) => (
        <div key={id} data-lit={id} style={{ left: 0 }}>
          <i />
          {i < NAMES && (
            <span dir="auto" style={{ left: 0 }}>
              {tree.twigs.get(id)!.name}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
