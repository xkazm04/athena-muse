// What the hand (or the keys) carries over the map, from the first step to the last. The cards follow by style alone;
// only what is drawn between them (`useCarry`) hears of each step. The place is told once, at the end.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent, type RefObject } from "react";
import type { CanvasApi, Grab } from "../../canvas/Canvas";
import { meet, seen } from "../../canvas/camera";
import { snapTo, type Guide } from "../../canvas/snap";
import type { Box, Spot } from "../../canvas/types";
import type { AreaPlace, Arrangement } from "./look";
import { HEART, carriedTo, withHanging, type Load, type Spots } from "./place";
import type { Scene } from "./scene";

/** Px on the screen within which an edge or a middle draws what is dragged into line. */
export const SNAP = 6;

export interface Carry extends Load {
  /** What was taken hold of: the others come along with it. */
  id: string;
  by: Spot;
  guides: readonly Guide[];
}
export interface CarryStore {
  get: () => Carry | null;
  set: (to: Carry | null) => void;
  on: (heard: () => void) => () => void;
}

function storeOf(): CarryStore {
  let now: Carry | null = null;
  const all = new Set<() => void>();
  return {
    get: () => now,
    set: (to) => {
      now = to;
      for (const heard of all) heard();
    },
    on: (heard) => {
      all.add(heard);
      return () => void all.delete(heard);
    },
  };
}
export const useCarry = (store: CarryStore): Carry | null => useSyncExternalStore(store.on, store.get);

const NONE: Spots = new Map();

interface Asks {
  root: RefObject<HTMLElement>;
  canvas: RefObject<CanvasApi>;
  scene: Scene;
  /** Where all of it stands now. */
  at: RefObject<Arrangement>;
  spots: Spots;
  picked: ReadonlySet<string>;
  /** Keeps what was let go in sight until the owner has it. */
  put: (moved: Spots) => void;
  onPlace: ((moved: Spots) => void) | undefined;
}

/** Where things were put, with what was just let go and the owner of the map has not given back yet. */
export function useSpots(places: Spots | undefined): [Spots, (moved: Spots) => void] {
  const [own, setOwn] = useState(NONE);
  const spots = useMemo(() => (own.size ? new Map([...(places ?? NONE), ...own]) : (places ?? NONE)), [places, own]);
  useEffect(() => setOwn(NONE), [places]);
  return [spots, useCallback((moved) => setOwn((o) => new Map([...o, ...moved])), [])];
}

export function useCarrying({ root, canvas, scene, at, spots, picked, onPlace, put }: Asks) {
  const [store] = useState(storeOf);
  const [, again] = useState(0);
  const now = useRef({ scene, spots, picked, onPlace, put });
  now.current = { scene, spots, picked, onPlace, put };

  /** The cards at their place by style alone; React writes the same when it draws them next. */
  const write = useCallback(
    (carry: Carry, by: Spot, carried: boolean) => {
      for (const el of root.current?.querySelectorAll<HTMLElement>("[data-thing], [data-area], [data-heart]") ?? []) {
        const id = el.dataset.heart === undefined ? el.dataset.thing : HEART;
        if (el.dataset.area !== undefined ? carry.area?.id !== el.dataset.area : !carry.things.has(id!)) continue;
        el.toggleAttribute("data-carried", carried);
        const b = carry.things.get(id ?? "");
        if (b) el.style.transform = `translate(${b.x + by.x}px, ${b.y + by.y}px)`;
      }
    },
    [root],
  );
  const load = useCallback(
    (id: string, alone: boolean): Carry | null => {
      const { scene, picked } = now.current;
      const from = at.current!;
      const area = scene.areas.find((a) => a.id === id);
      if (area) return from.areas.has(id) ? { id, by: { x: 0, y: 0 }, guides: [], area: { id, head: from.areas.get(id)!.head }, things: new Map(area.things.filter((t) => from.boxes.has(t)).map((t) => [t, from.boxes.get(t)!])) } : null;
      if (id === HEART) return { id, by: { x: 0, y: 0 }, guides: [], area: null, things: new Map([[HEART, from.heart]]) };
      if (!from.boxes.has(id)) return null;
      const ids = picked.has(id) ? picked : [id];
      const all = alone ? new Set(ids) : withHanging(ids, scene);
      return { id, by: { x: 0, y: 0 }, guides: [], area: null, things: new Map([...all].filter((t) => from.boxes.has(t)).map((t) => [t, from.boxes.get(t)!])) };
    },
    [at],
  );
  const step = useCallback(
    (carry: Carry, by: Spot, guides: readonly Guide[] = []) => {
      const next = { ...carry, by, guides };
      write(next, by, true);
      store.set(next);
      return next;
    },
    [store, write],
  );
  const finish = useCallback(() => {
    const carry = store.get();
    if (!carry) return;
    const { by } = carry;
    write(carry, by, false);
    store.set(null);
    again((n) => n + 1);
    if (!by.x && !by.y) return;
    const moved = carriedTo(carry, by, now.current.spots);
    now.current.put(moved);
    now.current.onPlace?.(moved);
  }, [store, write]);
  const cancel = useCallback(() => {
    const carry = store.get();
    if (!carry) return;
    write(carry, { x: 0, y: 0 }, false);
    store.set(null);
    again((n) => n + 1);
  }, [store, write]);

  const grab = useCallback(
    (e: PointerEvent<HTMLElement>): Grab | null => {
      const el = (e.target as Element).closest<HTMLElement>("[data-thing], [data-area], [data-rim]");
      const id = el?.dataset.thing ?? el?.dataset.area ?? (el && HEART);
      if (!id || !now.current.onPlace) return null;
      const alone = e.altKey;
      let carry: Carry | null = null;
      let others: { box: Box; id: string }[] = [];
      return {
        begin: () => {
          finish();
          carry = load(id, alone);
          if (!carry) return;
          const { boxes, areas } = at.current!;
          others = carry.area ? [...areas].filter(([a]) => a !== id).map(([a, p]: [string, AreaPlace]) => ({ id: a, box: p.box })) : [...boxes].filter(([t]) => !carry!.things.has(t)).map(([t, box]) => ({ id: t, box }));
          store.set(carry);
        },
        move: (by, { ctrl }) => {
          if (!carry) return;
          const from = carry.area ? at.current!.areas.get(id)!.box : carry.things.get(id)!;
          const held = { ...from, x: from.x + by.x, y: from.y + by.y };
          const c = canvas.current!;
          const sight = seen(c.camera(), c.view());
          const snap = ctrl ? null : snapTo(held, others.filter((o) => meet(o.box, sight)).map((o) => o.box), SNAP / c.camera().z);
          step(carry, snap ? { x: by.x + snap.by.x, y: by.y + snap.by.y } : by, snap?.guides);
        },
        end: finish,
        cancel,
      };
    },
    [at, canvas, cancel, finish, load, step, store],
  );
  // what is carried when the map goes is where it was let go
  useEffect(() => finish, [finish]);
  return { store, grab, load, step, finish, cancel };
}
