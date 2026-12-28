// Finding a decision by what it says: all the words one types, anywhere in its name or text, without accents and case.

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import type { Camera } from "../../canvas/types";
import type { Lit } from "./look";
import type { Placed } from "./place";
import type { Scene } from "./scene";

/** Letters no mark can be taken from, and those of Arabic that are written in two ways. */
const ALIKE: Readonly<Record<string, string>> = { ł: "l", ø: "o", đ: "d", ß: "ss", æ: "ae", œ: "oe", ı: "i", ى: "ي", ة: "ه", "\u0640": "" };
export const bare = (words: string): string => words.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[łøđßæœıىة\u0640]/g, (c) => ALIKE[c]!);

/** What fits: first the names that have all of the words, then the texts, each in the order the design is read. */
export function findIn(scene: Scene, typed: string): string[] {
  const parts = bare(typed).split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const order = [...new Set([...scene.areas.flatMap((a) => a.things), ...scene.things.keys()])].map((id) => scene.things.get(id)!);
  const has = (words: string) => parts.every((p) => words.includes(p));
  const named = order.filter((t) => has(bare(t.name)));
  const first = new Set(named);
  return [...named, ...order.filter((t) => !first.has(t) && has(bare(`${t.name} ${t.text}`)))].map((t) => t.id);
}

/** Px around what one flies to: it stands among its neighbours. */
const AROUND = 200;

export function useFinding(scene: Scene, at: Placed, root: RefObject<HTMLElement>, canvas: RefObject<CanvasApi>) {
  const [open, setOpen] = useState<{ camera: Camera; focus: Element | null } | null>(null);
  const [typed, setTyped] = useState("");
  const [i, setI] = useState(-1);
  const hits = useMemo(() => (open ? findIn(scene, typed) : []), [open, scene, typed]);
  const now = i >= 0 ? (hits[Math.min(i, hits.length - 1)] ?? null) : null;
  const isOpen = useRef(false);
  isOpen.current = !!open;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "f") return;
      const on = document.activeElement;
      // where the page has another field or layer, its keys are its own
      if (on && on !== document.body && !root.current?.contains(on)) return;
      e.preventDefault();
      if (isOpen.current) return root.current?.querySelector<HTMLInputElement>(".lm-lm-find input")?.select();
      setTyped("");
      setI(-1);
      setOpen({ camera: canvas.current!.camera(), focus: on });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [root, canvas]);
  /** How each thing stands while one looks for something: what fits as ever, the rest back. */
  const lit = useMemo(() => {
    if (!open || !typed.trim()) return null;
    const fits = new Set(hits);
    return new Map<string, Lit>([...scene.things.keys()].map((id) => [id, id === now ? "self" : fits.has(id) ? null : "dim"]));
  }, [open, typed, hits, now, scene]);
  return {
    open: !!open,
    typed,
    hits,
    now,
    lit,
    nth: now ? hits.indexOf(now) + 1 : 0,
    type: (words: string) => {
      setTyped(words);
      setI(-1);
    },
    step: (by: 1 | -1) => {
      if (!hits.length) return;
      const next = now === null ? (by > 0 ? 0 : hits.length - 1) : (hits.indexOf(now) + by + hits.length) % hits.length;
      setI(next);
      const box = at.boxes.get(hits[next]!);
      if (box) canvas.current?.fly(box, { pad: AROUND });
    },
    /** Escape: the view one had, and the keyboard where it was. */
    leave: () => {
      if (!open) return;
      canvas.current?.fly(open.camera);
      const to = open.focus && open.focus !== document.body && open.focus.isConnected ? (open.focus as HTMLElement) : root.current?.querySelector<HTMLElement>(".lm-cv");
      setOpen(null);
      to?.focus({ preventScroll: true });
    },
    /** One stays where one has flown to. */
    stay: () => setOpen(null),
  };
}
