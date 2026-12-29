// One word in the corner over a page of hers, and what it says under it: it unfolds by itself once, for a while, and by a
// press. Only one is open at a time, for they unfold into the same place.

import { useEffect, useId, useRef, useState, type FC, type ReactNode } from "react";

/** What has unfolded by itself already, here on this computer. */
const UNFOLDED = "athena.pages.unfolded";
export const kept = (name: string): string[] => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(name) ?? "[]");
    return Array.isArray(all) ? all.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
export const keep = (name: string, all: string[]) => {
  try {
    localStorage.setItem(name, JSON.stringify(all.slice(-40)));
  } catch {
    // it is said once more the next time
  }
};
export const wasUnfolded = (id: string): boolean => kept(UNFOLDED).includes(id);

/** So long it stands unfolded by itself. */
const UNFOLDS_MS = 14_000;
/** So long it has to stand to count as told: a page that is opened anew at once tells it again. */
const TOLD_MS = 3000;

let shut: (() => void) | null = null;

export interface FoldedProps {
  /** What it is about: once unfolded by itself, the same does not do so again. */
  id: string;
  word: string;
  step?: string;
  /** Another one has the place just now, or it is not known yet whether it has to: this one unfolds after it. */
  waits?: boolean;
  onFold?: () => void;
  /** Filled while it stands: the place it takes when it is unfolded. */
  place?: { current: (() => DOMRect) | null };
  children: ReactNode;
}

export const Folded: FC<FoldedProps> = ({ id, word, step, waits, onFold, place, children }) => {
  const [open, setOpen] = useState(() => !waits && !wasUnfolded(id)), box = useRef<HTMLDivElement>(null), under = useRef<HTMLDivElement>(null), says = useId();
  const folded = useRef(onFold);
  folded.current = onFold;
  useEffect(() => {
    if (!place) return;
    place.current = () => {
      const it = under.current!, was = it.hidden;
      it.hidden = false; // measured and put back before anything is painted
      const at = it.getBoundingClientRect();
      it.hidden = was;
      return at;
    };
    return () => void (place.current = null);
  }, [place]);
  useEffect(() => {
    if (waits || wasUnfolded(id)) return;
    setOpen(true);
    const told = setTimeout(() => keep(UNFOLDED, [...kept(UNFOLDED), id]), TOLD_MS);
    const fold = setInterval(() => {
      if (box.current?.matches(":hover") || box.current?.contains(document.activeElement)) return;
      clearInterval(fold);
      setOpen(false);
    }, UNFOLDS_MS);
    return () => (clearTimeout(told), clearInterval(fold));
  }, [id, waits]);
  useEffect(() => {
    if (!open) return;
    const mine = () => setOpen(false);
    shut?.();
    shut = mine;
    return () => {
      if (shut === mine) shut = null;
      folded.current?.();
    };
  }, [open]);
  return (
    <div ref={box} className="lm-making-over" data-step={step}>
      <button type="button" aria-expanded={open} aria-controls={says} onClick={() => setOpen(!open)}>{word}</button>
      <div ref={under} id={says} hidden={!open}>{children}</div>
    </div>
  );
};
