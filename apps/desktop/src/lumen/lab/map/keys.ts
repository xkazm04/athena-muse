// The map from the keys alone. One place on it is the keyboard's (`cursor`): it is the only stop in the page's tab order,
// it is always drawn and always in sight, and going there picks nothing. What a key does is what the hand does.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import { OVER, around, fit, mid } from "../../canvas/camera";
import type { Box, Camera } from "../../canvas/types";
import type { Reach } from "../views/reach";
import type { useCarrying } from "./carry";
import type { Arrangement, Look } from "./look";
import type { Scene } from "./scene";
import { nearestOn, sideOf, tiedTo, type Side } from "./steps";

/** Px of the world one press of an arrow moves a thing. */
export const STEP = 16;
/** Ms in which a second Z goes back though the first is still on its way. */
const ON_ITS_WAY = 950;

interface Asks {
  root: RefObject<HTMLElement>;
  canvas: RefObject<CanvasApi>;
  scene: Scene;
  reach: Reach;
  look: Look;
  at: Arrangement;
  picked: ReadonlySet<string>;
  pick: (ids: Iterable<string>) => void;
  toggle: (id: string) => void;
  carrying: ReturnType<typeof useCarrying>;
  movable: boolean;
  /** The ground is seen as in a mirror: the arrow to the right goes to where the world's left is. */
  flip: boolean;
  /** The area that is picked, and picking one. */
  land: string | null;
  choose: (area: string) => void;
  leaveLand: () => void;
  reword: (id: string) => void;
  onOpen?: (id: string) => void;
}

export function useKeys(asks: Asks) {
  const { root, canvas, scene, reach, look, at, picked, pick, toggle, carrying, movable, flip, land, choose, leaveLand, reword, onOpen } = asks;
  const [on, setOn] = useState<string | null>(null);
  const cursor = on && (at.boxes.has(on) || at.areas.has(on)) ? on : null;
  /** The arrows are to put the focus there; a press of the mouse has done so already. */
  const wants = useRef(false);
  /** What Alt and the arrows to the side go through: those tied the same way as the one they led to. */
  const row = useRef<{ at: string; of: readonly string[] } | null>(null);
  const nudging = useRef(false);
  const back = useRef<{ camera: Camera; when: number } | null>(null);

  const elOf = useCallback((id: string) => [...(root.current?.querySelectorAll<HTMLElement>("[data-thing], [data-area]") ?? [])].find((e) => e.dataset.thing === id || e.dataset.area === id), [root]);
  useLayoutEffect(() => {
    if (!wants.current || !cursor) return;
    wants.current = false;
    // the page behind must not scroll to it: the ground does
    elOf(cursor)?.focus({ preventScroll: true });
  }, [cursor, elOf]);

  /** Where a thing or an area's name stands in the world now. */
  const boxOf = (id: string): Box | null => {
    const own = at.boxes.get(id);
    if (own) return own;
    const [place, area] = [at.areas.get(id), scene.areas.find((a) => a.id === id)];
    if (!place || !area) return null;
    const { z } = canvas.current!.camera();
    const k = Math.min(look.head.most, Math.max(look.head.least, z)) / z;
    const s = look.headSize(area, place.box.w);
    return { x: look.sided && place.side < 0 ? place.head.x - (s.w + s.dx) * k : place.head.x + s.dx * k, y: place.head.y + s.dy * k, w: s.w * k, h: s.h * k };
  };
  const go = (id: string) => {
    if (id === cursor) elOf(id)?.focus({ preventScroll: true });
    else {
      wants.current = true;
      setOn(id);
    }
    const box = boxOf(id);
    if (box) canvas.current?.show(box);
  };
  const stops = (): [string, Box][] => [...at.boxes, ...scene.areas.flatMap((a) => (at.areas.has(a.id) ? [[a.id, boxOf(a.id)!] as [string, Box]] : []))];
  const from = (): Box => {
    const c = canvas.current!.camera();
    return (cursor && boxOf(cursor)) || { x: c.x, y: c.y, w: 0, h: 0 };
  };

  const settle = useCallback(() => {
    if (!nudging.current) return;
    nudging.current = false;
    carrying.finish();
  }, [carrying]);
  useEffect(() => {
    // Shift let go in another window is let go all the same
    window.addEventListener("blur", settle);
    return () => window.removeEventListener("blur", settle);
  }, [settle]);

  const nudge = (side: Side, alone: boolean) => {
    if (!cursor || !movable) return;
    const carry = (nudging.current && carrying.store.get()) || carrying.load(cursor, alone);
    if (!carry) return;
    nudging.current = true;
    const [x, y] = { left: [-STEP, 0], right: [STEP, 0], up: [0, -STEP], down: [0, STEP] }[side] as [number, number];
    const by = { x: carry.by.x + x, y: carry.by.y + y };
    carrying.step(carry, by);
    const box = boxOf(cursor)!;
    canvas.current!.show({ ...box, x: box.x + by.x, y: box.y + by.y });
  };
  const along = (side: Side) => {
    if (!cursor || !at.boxes.has(cursor)) return;
    if (side === "up" || side === "down") {
      const of = tiedTo(cursor, side, scene, reach).filter((id) => at.boxes.has(id));
      if (!of.length) return;
      row.current = { at: of[0]!, of };
      return go(of[0]!);
    }
    const t = scene.things.get(cursor);
    const of = row.current?.at === cursor ? row.current.of : (scene.hangs.get(t?.under ?? t?.area ?? "") ?? []);
    const to = of[(of.indexOf(cursor) + (side === "right" ? 1 : -1) + of.length) % of.length];
    if (!to || to === cursor || !at.boxes.has(to)) return;
    row.current = { at: to, of };
    go(to);
  };
  const whole = () => {
    const c = canvas.current!;
    const [now, all] = [c.camera(), fit(at.bounds, c.view(), { over: OVER })];
    const there = Math.abs(now.z / all.z - 1) < 0.01 && Math.hypot(now.x - all.x, now.y - all.y) * all.z < 4;
    if (back.current && (there || performance.now() - back.current.when < ON_ITS_WAY)) {
      c.fly(back.current.camera);
      back.current = null;
    } else {
      back.current = { camera: now, when: performance.now() };
      c.whole();
    }
  };
  const areaOf = (): string | null => {
    if (cursor && at.areas.has(cursor)) return cursor;
    const id = cursor ?? [...picked][0];
    return (id && scene.things.get(id)?.area) || null;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if ((e.target as Element).closest("[data-panel], input, textarea, [contenteditable]") || e.nativeEvent.isComposing) return;
    const side = sideOf(e.key, flip);
    const used = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (nudging.current) {
      if (e.key === "Escape") {
        nudging.current = false;
        carrying.cancel();
        return used();
      }
      if (!(side && e.shiftKey) && !["Shift", "Alt"].includes(e.key)) settle();
    }
    const ctrl = e.ctrlKey || e.metaKey;
    if (side && !ctrl) {
      used();
      if (e.shiftKey) return nudge(side, e.altKey);
      if (e.altKey) return along(side);
      const to = nearestOn(from(), side, stops(), cursor);
      return to ? go(to) : undefined;
    }
    if (ctrl && !e.altKey && e.key.toLowerCase() === "a") {
      used();
      const area = scene.areas.find((a) => a.id === areaOf());
      return area ? pick(area.things) : undefined;
    }
    if (ctrl || e.altKey) return;
    if (e.key === "Enter" && cursor) {
      used();
      if (at.areas.has(cursor)) (land === cursor ? onOpen : choose)?.(cursor);
      else if (picked.size === 1 && picked.has(cursor)) onOpen?.(cursor);
      else pick([cursor]);
    } else if (e.key === "F2" && cursor && at.boxes.has(cursor)) {
      used();
      reword(cursor);
    } else if (e.key === "Home") {
      used();
      setOn(null);
      root.current?.querySelector<HTMLElement>(".lm-cv")?.focus({ preventScroll: true });
      canvas.current?.fly({ ...mid(at.heart), z: canvas.current.camera().z });
    } else if (e.key === "Escape" && (picked.size || land)) {
      used();
      pick([]);
      if (land) leaveLand();
    } else if (e.key === "2") {
      const boxes = [...picked].flatMap((id) => at.boxes.get(id) ?? []);
      const box = boxes.length ? around(boxes) : cursor ? boxOf(cursor) : null;
      if (box) canvas.current?.fly(box);
      used();
    } else if (e.key === "z" || e.key === "Z") {
      used();
      whole();
    }
  };
  return {
    cursor,
    go,
    onKeyDown,
    onKeyUp: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === "Shift") settle();
    },
    /** Space, let go without having moved the ground. */
    onSpace: () => cursor && at.boxes.has(cursor) && toggle(cursor),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      const el = (e.target as Element).closest<HTMLElement>("[data-thing], [data-area]");
      const id = el?.dataset.thing ?? el?.dataset.area;
      if (id && id !== cursor) setOn(id);
    },
    onBlur: settle,
  };
}
