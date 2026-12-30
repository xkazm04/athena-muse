// A stand-in for the map in tests of what stands around it: every area, point and idea is a button that carries its marks,
// and does what the map's own do. The map itself is tested in views/ and mind/. In no build.

import type { MutableRefObject } from "react";
import type { ViewProps } from "../views/types";

export function CanvasView({ lab, marks, drafts, under, pointed, back, onPoint, onOpen, onAbout }: ViewProps) {
  const on = (is: boolean) => (is ? "" : undefined);
  return (
    <div data-plain-view="" {...(under ? { inert: "" } : null)}>
      {[...lab.areas, ...lab.points, ...lab.ideas].map(({ id, name }) => (
        <button
          key={id}
          type="button"
          data-rove={id}
          data-asked={on(marks.asked.has(id))}
          data-clash={on(marks.clash.has(id))}
          data-new={on(marks.lit.has(id))}
          data-draft={on(marks.drafts.has(id))}
          data-on={on(pointed === id || (drafts && marks.drafts.has(id)))}
          onPointerOver={() => onPoint(id)}
          onPointerLeave={() => onPoint(null)}
          onClick={(e) => {
            if (e.altKey) return onAbout(id);
            (back as MutableRefObject<string | null>).current = id;
            onOpen(id);
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
