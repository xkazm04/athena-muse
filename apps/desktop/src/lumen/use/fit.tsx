// The workspace's fit rules for real data (DESIGN.md "The stage"; PORT.md principle 4). Text that does
// not fit is never cut mid-word: a line steps aside whole and its words go to the tooltip; a list shows
// the items that fit whole and counts the rest; everything reads whole at L1. No layout is tuned to any
// one project's copy: each rule measures what it holds, at the size it is given.

import { Children, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { t } from "../locale/t";
import { onLetters } from "../theme/letters";

/** The element's size in CSS pixels, kept as it changes; `fallback` where nothing measures (tests). */
export function useSize<T extends Element>(fallback: { w: number; h: number }): [RefObject<T>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState(fallback);
  // names measured as they are drawn are measured again when the letters change
  const [, setLetters] = useState(0);
  useLayoutEffect(() => onLetters(() => setLetters((n) => n + 1)), []);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setSize((s) => (Math.abs(s.w - r.width) < 1 && Math.abs(s.h - r.height) < 1 ? s : { w: r.width, h: r.height }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/** One line of words that steps aside whole when it would be cut; the words stay as its tooltip. */
export function FitLine({ text, className = "lm-u-line", children }: { text: string; className?: string; children?: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      el.hidden = false;
      const cut = el.scrollWidth > el.clientWidth + 1;
      el.hidden = cut;
      if (cut) box.title = text;
      else if (box.title === text) box.removeAttribute("title");
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    const letters = onLetters(fit);
    return () => {
      ro.disconnect();
      letters();
    };
  }, [text]);
  return (
    <p ref={ref} className={className} title={text}>
      {children ?? text}
    </p>
  );
}

/**
 * Whole items only: the items that fit the box show, the rest step aside and are counted ("+2 more").
 * An item whose own words would be cut steps aside too, never shown cut. Every item keeps its words as
 * its tooltip (the item's own `title`).
 */
export function FitList({ children, className = "lm-u-fit", more = true, label, style }: { children: ReactNode; className?: string; more?: boolean; label?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children);
  const [hidden, setHidden] = useState(0);
  const key = items.length;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      const kids = [...el.children].filter((c) => !c.hasAttribute("data-more")) as HTMLElement[];
      kids.forEach((k) => (k.hidden = false));
      const tail = el.querySelector<HTMLElement>("[data-more]");
      if (tail) tail.hidden = false;
      const room = el.clientHeight;
      // side by side (a wide panel's stages), the count sits in the row and only the width can run out
      const row = getComputedStyle(el).flexDirection === "row";
      const reserve = tail && !row ? tail.offsetHeight + 4 : 0;
      const width = el.clientWidth;
      // everything after the first that does not fit goes with it: all of them are read, and only then set aside,
      // so the page is laid out once
      const first = kids.findIndex((k, i) => {
        const last = i === kids.length - 1;
        const bottom = k.offsetTop + k.offsetHeight; // the list is positioned: offsets are its own
        const over = row ? k.offsetLeft + k.offsetWidth > width + 1 || bottom > room + 1 : bottom > room - (last ? 0 : reserve) + 1;
        return over || [...k.querySelectorAll<HTMLElement>("[data-whole]")].some((w) => w.scrollWidth > w.clientWidth + 1);
      });
      const gone = first < 0 ? 0 : kids.length - first;
      for (const k of kids.slice(kids.length - gone)) k.hidden = true;
      if (tail) tail.hidden = gone === 0;
      setHidden(gone);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const letters = onLetters(fit);
    return () => {
      ro.disconnect();
      letters();
    };
  }, [key]);
  return (
    <div ref={ref} className={className} role={label ? "list" : undefined} aria-label={label} style={style}>
      {items}
      {more ? (
        <span className="lm-u-more" data-more="" hidden={hidden === 0}>
          {t("use.fit.more", { n: hidden })}
        </span>
      ) : null}
    </div>
  );
}
