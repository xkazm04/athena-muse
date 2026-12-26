// What moved on the canvas glides from where it stood: a name to its new place and letter size, a card's
// ground to its new edges, and what is new fades in. Position, letter size and opacity, nothing else; calm
// or reduced motion lands at once.

const GLIDE = { duration: 520, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };
const COME = { duration: 420, easing: "ease-out" };

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
}

/** Where everything stood after the last flight, by its key. */
export type Spots = Map<string, Spot>;

function spotsOf(host: HTMLElement): { spots: Spots; els: Map<string, HTMLElement> } {
  const o = host.getBoundingClientRect();
  const spots: Spots = new Map();
  const els = new Map<string, HTMLElement>();
  for (const el of host.querySelectorAll<HTMLElement>("[data-fly]")) {
    if (el.closest("[hidden]")) continue;
    const r = el.getBoundingClientRect();
    const key = el.dataset.fly!;
    spots.set(key, { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, size: parseFloat(getComputedStyle(el).fontSize) || 1 });
    els.set(key, el);
  }
  return { spots, els };
}

/** Ends what still glides, where it was going to: under way a name is scaled, and would be measured wrong. */
export function land(host: HTMLElement): void {
  for (const a of host.getAnimations?.({ subtree: true }) ?? []) if (a.id === "lm-lab") a.cancel();
}

/** Plays every `[data-fly]` from where it stood in `before` to where it stands now; answers where that is.
 *  A `[data-ground]` is a card's empty ground: it takes its edges along rather than being scaled. */
export function fly(host: HTMLElement, before: Spots, stilled: boolean): Spots {
  land(host);
  const { spots, els } = spotsOf(host);
  if (stilled || !before.size || typeof host.animate !== "function") return spots;
  for (const [key, now] of spots) {
    const el = els.get(key)!;
    const was = before.get(key);
    if (!was) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { ...COME, id: "lm-lab" });
      continue;
    }
    const dx = was.x - now.x;
    const dy = was.y - now.y;
    if ("ground" in el.dataset) {
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(was.w - now.w) + Math.abs(was.h - now.h) < 2) continue;
      el.animate(
        [
          { left: `${dx}px`, top: `${dy}px`, width: `${was.w}px`, height: `${was.h}px`, right: "auto", bottom: "auto" },
          { left: "0px", top: "0px", width: `${now.w}px`, height: `${now.h}px`, right: "auto", bottom: "auto" },
        ],
        { ...GLIDE, id: "lm-lab" },
      );
      continue;
    }
    const scale = was.size / now.size;
    if (Math.abs(dx) + Math.abs(dy) < 1 && Math.abs(scale - 1) < 0.01) continue;
    // a name keeps the side it reads from: under Arabic that is its right edge
    const rtl = getComputedStyle(el).direction === "rtl";
    const side = rtl ? was.x + was.w - (now.x + now.w) : dx;
    const origin = rtl ? "100% 0" : "0 0";
    el.animate(
      [
        { transformOrigin: origin, transform: `translate(${side}px, ${dy}px) scale(${scale})` },
        { transformOrigin: origin, transform: "none" },
      ],
      { ...GLIDE, id: "lm-lab" },
    );
  }
  return spots;
}
