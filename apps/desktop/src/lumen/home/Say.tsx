// What she says at home, over the line (ADR 0117). What she is made of steps back behind it, so it reads on her as
// well as beside her.

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useHer } from "../her/store";

/** `w`, `h`: the window's, so it is measured again with it. */
export function Say({ text, children, w, h, role }: { text: string; children?: ReactNode; w: number; h: number; role?: "alert" }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !her || !there) return;
    const { left, top, right, bottom } = el.getBoundingClientRect();
    if (right > left) her.words({ left, top, right, bottom });
    return () => her.words(null);
  }, [her, there, text, w, h]);
  return (
    <p ref={ref} className="lm-home__say" role={role} dir="auto">
      {text}
      {children}
    </p>
  );
}
