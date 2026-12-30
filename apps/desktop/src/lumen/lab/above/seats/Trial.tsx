// While the takes on something new are tried: with `?takes` in the window's address one of them stands in the lab in place of the
// plain light, and a press changes which. It goes, with the takes, once one is chosen.

import { lazy, Suspense, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import type { AboveProps } from "../design";

const FOUND = import.meta.glob<{ Above: ComponentType<AboveProps> }>("./*/Above.tsx");
const TAKES = Object.entries(FOUND).map(([at, load]) => ({ name: at.split("/")[1]!, Take: lazy(() => load().then((m) => ({ default: m.Above }))) }));
const KEY = "lm-lab-take";
export const TRIED = TAKES.length > 0 && new URLSearchParams(window.location.search).has("takes");

export function Trial(props: AboveProps) {
  const [name, setName] = useState(() => localStorage.getItem(KEY) ?? TAKES[0]!.name);
  const on = TAKES.find((x) => x.name === name) ?? TAKES[0]!;
  return (
    <>
      <div className="lm-above-tried">
        <Suspense fallback={null}>
          <on.Take key={on.name} {...props} />
        </Suspense>
      </div>
      {createPortal(
        <div className="lm-above-takes" role="group">
          {TAKES.map((x) => (
            <button key={x.name} type="button" aria-pressed={x === on} onClick={() => (localStorage.setItem(KEY, x.name), setName(x.name))}>
              {x.name}
            </button>
          ))}
        </div>,
        document.querySelector("[data-lumen]") ?? document.body,
      )}
    </>
  );
}
