// The map as it stands at this moment: names and branches are written by style alone, many times a second while something
// moves, and React only says what there is. When the arrangement changes everything goes to its new place in one movement,
// and the camera with it, so that what was pressed stays under the hand.

import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import { boxToScreen } from "../../canvas/camera";
import type { Camera, Spot } from "../../canvas/types";
import type { Laid, Placed, Sizes } from "./arrange";
import { branchOf, tieOf, type Stood } from "./curve";
import { FAR, MID, sizesFrom, type Size } from "./far";
import { hidden, shown, type Folds } from "./folds";
import { HEART, wayIn, type Tree } from "./tree";

/** Ms in which the others make room. */
export const MAKES_ROOM = 460;

export interface Intent {
  /** It stays where it is on the screen. */
  keep?: string;
  /** The one it is about: until that stands on the map there is nowhere to go. */
  to?: string;
  /** Where the camera goes instead, told where it would be; null leaves it there. */
  fly?: (to: Laid, stays: Camera) => Camera | null;
}
interface Drawn {
  root: RefObject<HTMLElement>;
  canvas: RefObject<CanvasApi>;
  tree: Tree;
  folds: Folds;
  sizes: Sizes;
  laid: Laid;
  /** What is read: its ties are drawn. */
  open: string | null;
  flip: boolean;
  still: boolean;
  /** Not yet: the size of what has opened is not known. */
  waits: boolean;
  /** Where nobody pressed anything: the first of these that is in sight stays where it is. */
  holds: readonly (string | null)[];
  /** The first words there were stand in the middle, and the design grows out of them. */
  grows: boolean;
}

const thickAt = (z: number) => Math.max(1, Math.min(3, Math.round((6 * 0.62) / z) / 6));

export function useDrawn(now: Drawn) {
  const { canvas, tree, folds, laid, sizes, open, flip, still, waits } = now;
  const last = useRef(now);
  last.current = now;
  const pos = useRef(new Map<string, Spot>());
  const there = useRef<ReadonlySet<string>>(new Set());
  const intent = useRef<Intent | null>(null);
  /** What the camera is on its way to. */
  const going = useRef<Intent | null>(null);
  const thick = useRef(1);
  const heard = useRef(new Set<() => void>());
  const flying = useRef(0);
  /** The camera is the person's from the moment a hand is on it. */
  const taken = useRef(false);

  const stood = useCallback((id: string): Stood => {
    const { tree, laid, sizes } = last.current;
    return { ...(pos.current.get(id) ?? laid.at.get(id)!), size: laid.at.get(id) ?? sizes.get(id)!, twig: tree.twigs.get(id)! };
  }, []);
  /** `ids`: only these have moved. */
  const write = useCallback(
    (ids?: Iterable<string>) => {
      const { root, tree, laid, folds, open, flip } = last.current;
      const el = root.current;
      if (!el) return;
      const names = new Map([...el.querySelectorAll<HTMLElement>("[data-twig]")].map((e) => [e.dataset.twig!, e]));
      const lines = new Map([...el.querySelectorAll<SVGGElement>("[data-branch]")].map((e) => [e.dataset.branch!, e]));
      for (const id of ids ?? laid.at.keys()) {
        const p = pos.current.get(id);
        const name = names.get(id);
        if (!p || !name) continue;
        name.style.transform = `translate(${p.x}px, ${p.y}px)${flip ? " scaleX(-1)" : ""}`;
        const [g, up] = [lines.get(id), tree.twigs.get(id)?.up];
        if (!g || !up) continue;
        const forks = shown(tree, folds, up).length > 0;
        const { strands, line } = branchOf(stood(id), stood(up), laid.roots.get(id), { more: up !== HEART && hidden(tree, folds, up) > 0, forks }, thick.current);
        const [a, b, c] = g.children;
        a!.setAttribute("d", strands);
        b!.setAttribute("d", line);
        c!.setAttribute("d", line);
      }
      const ties = el.querySelector("[data-ties]");
      if (ties) {
        const to = open && laid.at.has(open) ? tree.ties.filter((x) => x.from === open || x.to === open).flatMap((x) => {
          // what is folded away is tied to from the last of its branch that stands there
          const other = wayIn(tree, x.from === open ? x.to : x.from).find((id) => laid.at.has(id));
          return other && other !== HEART && other !== open ? [tieOf(stood(open), stood(other))] : [];
        }) : [];
        ties.setAttribute("d", [...new Set(to)].join(""));
      }
      for (const h of heard.current) h();
    },
    [stood],
  );
  const lift = useRef<{ z: number; laid: Laid | null; by: Map<string, Size> }>({ z: 0, laid: null, by: new Map() });
  const looked = useCallback(() => {
    const [el, z] = [last.current.root.current, last.current.canvas.current?.camera().z ?? 1];
    if (!el) return;
    el.dataset.far = z < FAR ? "far" : z < MID ? "mid" : "";
    const t = thickAt(z);
    const { laid, tree } = last.current;
    // only another zoom or another arrangement draws the names from afar at another size
    if (lift.current.z !== z || lift.current.laid !== laid) {
      const had = lift.current.by;
      const by = sizesFrom(z, laid, tree);
      lift.current = { z, laid, by };
      const names = new Map([...el.querySelectorAll<HTMLElement>('[data-twig]:is([data-kind="area"], [data-kind="heart"])')].map((e) => [e.dataset.twig!, e]));
      for (const [id, n] of by) {
        if (had.get(id)?.by === n.by && !had.get(id)!.turned === !n.turned) continue;
        const name = names.get(id);
        if (!name) {
          by.delete(id);
          continue;
        }
        name.style.setProperty("--lm-mind-lift", (n.by || 1).toFixed(3));
        name.toggleAttribute("data-lost", !n.by);
        name.toggleAttribute("data-turned", !!n.turned);
      }
    }
    el.style.setProperty("--lm-mind-thick", t.toFixed(3));
    if (t !== thick.current) {
      thick.current = t;
      write();
    } else for (const h of heard.current) h();
  }, [write]);

  const halt = useCallback(() => {
    cancelAnimationFrame(flying.current);
    flying.current = 0;
  }, []);
  useLayoutEffect(() => {
    if (waits) return;
    const c = canvas.current;
    const { at } = laid;
    const [from, to] = [new Map<string, Spot>(), at];
    for (const [id, p] of at) {
      const up = tree.twigs.get(id)!.up;
      const had = there.current.has(id) ? pos.current.get(id) : undefined;
      const of = up ? pos.current.get(up) : undefined;
      // what comes grows out of the end of what it hangs on
      const begins = !there.current.size && last.current.grows;
      from.set(id, begins ? { x: -p.w / 2, y: -p.th / 2 } : had ?? (of && there.current.has(up!) ? { x: of.x + (tree.twigs.get(id)!.side > 0 ? at.get(up!)!.w : -p.w), y: of.y } : { x: p.x, y: p.y }));
    }
    there.current = new Set(at.keys());
    const c0 = c?.camera();
    const inSight = (id: string | null): id is string => {
      const p = id && at.has(id) && from.get(id);
      if (!p || !c || !c0) return false;
      const [s, { size, insets: i }] = [boxToScreen(c0, c.view(), { ...p, w: at.get(id)!.tw, h: at.get(id)!.th }), c.view()];
      return s.x + s.w > i.left && s.x < size.w - i.right && s.y + s.h > i.top && s.y < size.h - i.bottom;
    };
    const keeps = last.current.holds.find(inSight);
    // it was still on its way when something made room once more: it goes on to the same place
    const goes = flying.current && !taken.current ? going.current : null;
    const want = intent.current ?? goes ?? (keeps ? { keep: keeps } : null);
    // the way to it is still being unfolded
    const early = want?.to && !at.has(want.to) ? want : null;
    intent.current = early;
    going.current = want?.fly && !early ? want : null;
    let c1 = c0;
    if (c0 && want?.keep && at.has(want.keep)) {
      const [a, b] = [from.get(want.keep)!, at.get(want.keep)!];
      c1 = { ...c0, x: c0.x + b.x - a.x, y: c0.y + b.y - a.y };
    }
    if (c1 && want?.fly && !early) c1 = want.fly(laid, c1) ?? c1;
    halt();
    taken.current = false;
    const set = (e: number) => {
      for (const [id, a] of from) {
        const b = to.get(id)!;
        pos.current.set(id, { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e });
      }
      write();
      if (c && c0 && c1 && c1 !== c0 && !taken.current) c.fly({ x: c0.x + (c1.x - c0.x) * e, y: c0.y + (c1.y - c0.y) * e, z: c0.z * (c1.z / c0.z) ** e }, { jump: true });
    };
    const moves = c1 !== c0 || [...from].some(([id, a]) => a.x !== to.get(id)!.x || a.y !== to.get(id)!.y);
    if (still || !moves) return set(1);
    set(0);
    // from the first picture on: on a busy computer nothing is jumped over
    let begun = 0;
    const step = (t: number) => {
      begun ||= t;
      const q = Math.min(1, (t - begun) / MAKES_ROOM);
      flying.current = q < 1 ? requestAnimationFrame(step) : 0;
      set(1 - (1 - q) ** 3);
    };
    flying.current = requestAnimationFrame(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when things stand otherwise, and not when something else is drawn
  }, [laid, waits]);
  // names and lines are new elements, or lie the other way round
  useLayoutEffect(() => {
    lift.current = { z: 0, laid: null, by: new Map() };
    write();
    looked();
  }, [tree, folds, sizes, open, flip, write, looked]);
  useLayoutEffect(() => halt, [halt]);

  return useMemo(
    () => ({
      /** What the camera and the pressed one do with the next arrangement. */
      next: (to: Intent) => void (intent.current = to),
      /** Puts everything where it stands: for names that were not drawn yet when that was reckoned. */
      put: () => write(),
      /** Whether the camera is on its way somewhere by that, or about to be. */
      bound: (): boolean => !!intent.current?.fly || (!!flying.current && !!going.current && !taken.current),
      /** Where everything stands now, also on its way. */
      standing: (): ReadonlyMap<string, Placed> => new Map([...last.current.laid.at].map(([id, p]) => [id, { ...p, ...(pos.current.get(id) ?? {}) }])),
      watch: (h: () => void) => {
        heard.current.add(h);
        return () => void heard.current.delete(h);
      },
      looked,
      /** A hand is on the ground: the camera is its own from now on. */
      take: () => void (taken.current = true),
      /** Moves these by hand, from where they were when it took hold of them. */
      pull: (from: ReadonlyMap<string, Spot>, by: Spot) => {
        halt();
        for (const [id, p] of from) pos.current.set(id, { x: p.x + by.x, y: p.y + by.y });
        write(from.keys());
      },
    }),
    [halt, looked, write],
  );
}
