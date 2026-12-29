// The hand and the keyboard over a field of small marks (ADR NEXT-sp): the project nearest to the hand speaks, a press
// opens it, a longer way carries it to another kind, and the arrows go from one to the next by where they stand.

import { type PointerEvent, type MouseEvent, type FocusEvent, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Item } from "./model";
import { type Mark, nearestTo, towards, type Way } from "./marks";
import { type Board, useCarries } from "./Portfolio";

export interface Hand {
  /** The project that is pointed at, by the hand or by the keyboard. */
  at: string | null;
  /** The kind the hand is over. */
  over: string | null;
  field: {
    ref: RefObject<HTMLDivElement>;
    onPointerMove: (e: PointerEvent) => void;
    onPointerLeave: () => void;
    onPointerDown: (e: PointerEvent) => void;
    onClickCapture: (e: MouseEvent) => void;
    onClick: (e: MouseEvent) => void;
    onFocus: (e: FocusEvent) => void;
    onBlur: () => void;
  };
}

const projectOf = (target: EventTarget) => (target as Element).closest<HTMLElement>("[data-project]")?.dataset.project;

/** `marks` stand in px of the field. `reach` is how far from a mark the hand may be; `kindAt` names the kind at a point,
 *  and `onKind` is what a press there does where no project is meant. */
export function useHand(board: Board, marks: readonly Mark[], reach: number, kindAt: (x: number, y: number) => string | null, onKind: (name: string) => void): Hand {
  const ref = useRef<HTMLDivElement>(null);
  const carry = useCarries();
  const [at, setAt] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const items = useMemo(() => new Map(board.groups.flatMap((g) => g.items.map((i) => [i.id, { item: i, group: g.name }] as const))), [board.groups]);
  const el = (id: string) => ref.current?.querySelector<HTMLElement>(`[data-project="${CSS.escape(id)}"]`);
  const spot = (e: { clientX: number; clientY: number }): [number, number] => {
    const box = ref.current?.getBoundingClientRect();
    return [e.clientX - (box?.left ?? 0), e.clientY - (box?.top ?? 0)];
  };
  /** The project a press means: the one whose words are pressed, or the nearest one; none on another button. */
  const meant = (e: { clientX: number; clientY: number; target: EventTarget }): string | undefined => projectOf(e.target) ?? ((e.target as Element).closest("button") ? undefined : nearestTo(marks, ...spot(e), reach)?.id);

  board.arrows.current = (way: Way) => {
    const here = projectOf(document.activeElement ?? document.body) ?? at;
    const from = marks.find((m) => m.id === here);
    const next = from ? towards(marks, from, way) : marks.find((m) => items.get(m.id)?.item.life === "waits") ?? marks[0];
    if (next) el(next.id)?.focus({ preventScroll: true });
  };
  useEffect(() => {
    const { arrows } = board;
    return () => void (arrows.current = null);
  }, [board.arrows]); // eslint-disable-line react-hooks/exhaustive-deps

  const held = (e: PointerEvent): { item: Item; group: string } | undefined => {
    const id = meant(e);
    return id === undefined ? undefined : items.get(id);
  };
  return {
    at: at !== null && items.has(at) ? at : null,
    over,
    field: {
      ref,
      onPointerMove: (e) => {
        setAt(meant(e) ?? null);
        setOver((e.target as Element).closest("button:not([data-project])") ? ((e.target as Element).closest<HTMLElement>("[data-group]")?.dataset.group ?? null) : kindAt(...spot(e)));
      },
      onPointerLeave: () => {
        setAt(null);
        setOver(null);
      },
      onPointerDown: (e) => {
        const it = held(e);
        if (it) carry(it.item, it.group).onPointerDown(e);
      },
      onClickCapture: (e) => {
        const first = board.all[0];
        if (first) carry(first, "").onClickCapture(e);
      },
      onClick: (e) => {
        const id = meant(e);
        if (id !== undefined) return board.open(id, el(id));
        if ((e.target as Element).closest("button")) return;
        const kind = kindAt(...spot(e));
        if (kind !== null) onKind(kind);
      },
      onFocus: (e) => {
        const id = projectOf(e.target);
        if (id) setAt(id);
      },
      onBlur: () => setAt(null),
    },
  };
}
