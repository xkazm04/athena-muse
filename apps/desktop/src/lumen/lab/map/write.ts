// Writing on the ground: one field at a time, a new thought or the words of a decision. What is typed is kept here and
// not in the field, so it outlives every redraw; and nothing typed goes without being asked for.

import { useCallback, useRef, useState } from "react";
import { apart, mid } from "../../canvas/camera";
import type { Spot } from "../../canvas/types";
import type { Arrangement } from "./look";
import type { Thing } from "./scene";

/** A decision's name, and what it says in full. */
export interface Words {
  name: string;
  text: string;
}
interface Place {
  /** The corner of the field in the world: it stays there whatever is drawn around it. */
  at: Spot;
  was: Words;
}
export type Writing = Place & ({ kind: "new"; area: string | null } | { kind: "words"; id: string; tier: Thing["tier"]; w: number; h: number });

/** The area a place belongs to: the one it is in or nearest to; among equals the one whose middle is nearer. */
export function areaAt(at: Arrangement, p: Spot): string | null {
  const here = { ...p, w: 0, h: 0 };
  let best: { id: string; far: number; deep: number } | null = null;
  for (const [id, { box }] of at.areas) {
    const [far, m] = [apart(box, here), mid(box)];
    const deep = Math.hypot(m.x - p.x, m.y - p.y);
    if (!best || far < best.far || (far === best.far && deep < best.deep)) best = { id, far, deep };
  }
  return best?.id ?? null;
}

export function useWriting() {
  const [writing, setWriting] = useState<Writing | null>(null);
  const [asking, setAsking] = useState(false);
  const typed = useRef<Words>({ name: "", text: "" });
  const now = useRef(writing);
  now.current = writing;
  const touched = useCallback(() => !!now.current && (typed.current.name !== now.current.was.name || typed.current.text !== now.current.was.text), []);

  /** Begins one; false when words nobody kept yet stand in another: that one stays. */
  const begin = useCallback(
    (to: Writing): boolean => {
      if (touched()) {
        setAsking(true);
        return false;
      }
      typed.current = { ...to.was };
      setAsking(false);
      setWriting(to);
      return true;
    },
    [touched],
  );
  const end = useCallback(() => {
    typed.current = { name: "", text: "" };
    now.current = null;
    setAsking(false);
    setWriting(null);
  }, []);
  /** Escape: an untouched field goes, a written one asks once. True when it is gone. */
  const leave = useCallback((): boolean => {
    if (touched() && !asking) {
      setAsking(true);
      return false;
    }
    end();
    return true;
  }, [asking, end, touched]);
  const type = useCallback((part: keyof Words, value: string) => {
    typed.current[part] = value;
    setAsking(false);
  }, []);
  const into = useCallback((area: string) => setWriting((w) => (w?.kind === "new" ? { ...w, area } : w)), []);
  return { writing, asking, typed, begin, end, leave, type, into, touched, stay: useCallback(() => setAsking(false), []) };
}
