// The first round of a design: what she drew grows out of the person's sentence, once. The lines run out from the
// middle, then the names come, then the cards; a hand on the ground has all of it there at once.

import { useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { motionStilled } from "../../../../ui/look";
import { mid, middle } from "../../../canvas/camera";
import type { Seen } from "../../../canvas/Canvas";
import type { Spot } from "../../../canvas/types";
import type { Arrangement } from "../../map/look";
import { LONG } from "../Beginning";

/** Ms: when each kind begins, how much later the farthest of it comes, and how long one takes. All of it is there after
 *  `GROWS`. */
export const GROWS = 1200;
const LINES = { from: 180, spread: 0, takes: 540 };
const NAMES = { from: 420, spread: 220, takes: 240 };
const CARDS = { from: 620, spread: 280, takes: 300 };
const LAST = { from: 900, spread: 0, takes: 300 };
/** The sentence is gone before a line runs where it stood. */
const GOES = 260;
const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)";

/** Everything on the ground comes in its turn, by how far it lies from the middle. */
export function grow(root: HTMLElement, at: Arrangement): Animation[] {
  const c = mid(at.heart);
  const far = (p: Spot) => Math.hypot(p.x - c.x, p.y - c.y);
  const { x, y, w, h } = at.bounds;
  const reach = Math.max(1, ...[x, x + w].flatMap((px) => [y, y + h].map((py) => far({ x: px, y: py }))));
  const all: Animation[] = [];
  const come = (el: Element, when: typeof NAMES, from: Keyframe, to: Keyframe, away = 0) =>
    all.push(el.animate([from, to], { delay: when.from + when.spread * Math.min(1, away / reach), duration: when.takes, easing: EASE, fill: "backwards" }));
  for (const el of root.querySelectorAll(".lm-cv__world > *")) {
    const thing = (el as HTMLElement).dataset?.thing;
    if ((el as HTMLElement).dataset?.heart !== undefined) come(el, { ...LINES, takes: 300 }, { opacity: 0 }, { opacity: 1 });
    else if (thing) {
      const box = at.boxes.get(thing);
      come(el, CARDS, { opacity: 0 }, { opacity: 1 }, box ? far(mid(box)) : reach);
    } else if (/\blm-say-/.test(el.getAttribute("class") ?? "")) come(el, LAST, { opacity: 0 }, { opacity: 1 });
    // the ground and its lines: uncovered from the middle outwards
    else if (el instanceof SVGElement) come(el, LINES, { clipPath: `circle(0px at ${c.x}px ${c.y}px)` }, { clipPath: `circle(${Math.ceil(reach)}px at ${c.x}px ${c.y}px)` });
    else come(el, LINES, { opacity: 0 }, { opacity: 1 });
  }
  for (const el of root.querySelectorAll(".lm-cv__pins > *")) {
    const area = el.querySelector<HTMLElement>("[data-area]")?.dataset.area ?? (el as HTMLElement).dataset.area;
    const place = area ? at.areas.get(area) : undefined;
    if (!el.classList.contains("lm-say-was")) come(el, place ? NAMES : LAST, { opacity: 0 }, { opacity: 1 }, place ? far(place.head) : 0);
  }
  return all;
}

/** Stands among what is drawn, so it is there in the very moment that is. `on`: this design was empty a moment ago. */
export function Grows({ on, at }: { on: MutableRefObject<boolean>; at: Arrangement }) {
  const el = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = el.current?.closest<HTMLElement>(".lm-cv");
    if (!on.current || !root) return;
    on.current = false;
    if (motionStilled() || !root.animate) return;
    const all = grow(root, at);
    const ready = () => {
      for (const a of all) a.finish();
    };
    const hand = ["pointerdown", "wheel", "keydown"] as const;
    for (const k of hand) window.addEventListener(k, ready, { capture: true, passive: true, once: true });
    const done = setTimeout(() => hand.forEach((k) => window.removeEventListener(k, ready, true)), GROWS);
    return () => clearTimeout(done);
    // once, for what stood there first
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <i ref={el} className="lm-say-grows" hidden />;
}

/** The person's own sentence goes into the middle, where the design has its name from now on. */
export function Was({ words, see, heart }: { words: string; see: Seen; heart: Spot }) {
  const el = useRef<HTMLSpanElement>(null);
  const [gone, setGone] = useState(() => motionStilled());
  useLayoutEffect(() => {
    if (!el.current?.animate) return setGone(true);
    const a = el.current.animate([{ opacity: 1 }, { opacity: 0, scale: "0.5" }], { duration: GOES, easing: "ease-in", fill: "forwards" });
    a.onfinish = () => setGone(true);
    return () => a.cancel();
  }, []);
  if (gone) return null;
  const m = middle(see.view);
  const to = { x: m.x + (heart.x - see.camera.x) * see.camera.z, y: m.y + (heart.y - see.camera.y) * see.camera.z };
  return (
    <p className="lm-say-was" data-long={words.length > LONG ? "" : undefined} dir="auto" aria-hidden style={{ left: 0, transform: `translate(${to.x}px, ${to.y}px) translate(-50%, -50%)` }}>
      <span ref={el}>{words}</span>
    </p>
  );
}
