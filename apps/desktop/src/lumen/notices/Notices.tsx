// The one stack at the top of the page, at its end (ADR 0227): at most three notices, and how many more there are. It
// takes no focus and lies over no dropdown of the bar: while one is open there the stack stands beside it, or waits where
// there is no room for both. One that passes waits in the bar after a while; the time stands still while the pointer or the keyboard is on
// the stack, and while the window is not seen.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMain } from "../../main/store";
import { t, useLocale } from "../locale/t";
import { togglePop, usePop, useSheet } from "../shell/state";
import { NoticeCard } from "./Card";
import { arrive, expire, inOrder, rest, useNotices, type Row } from "./store";
import "./notices.css";

export const SHOWN_MAX = 3;
/** So long one that passes stands over the page. */
export const SOON_MS = 12_000;
/** So long it has to stand to count as told. */
export const TOLD_MS = 3000;
const BEAT_MS = 250;
/** Between the stack and what is open beside it, and to the edge of the window. */
const GAP = 12;

/** What opens where the stack stands: the bar's dropdowns and a project's files. */
const OPENS = "[data-lm-pop], .lm-br-panel";

/** `alone`: a page without the bar, so nothing can wait there: what stays can only be answered. */
export function Notices({ alone }: { alone?: boolean }) {
  useLocale();
  const all = useNotices((s) => s.rows);
  const route = useMain((s) => s.route);
  const pop = usePop((s) => s.open);
  const signing = useSheet((s) => s.open);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => arrive(route), [route]);

  const over = inOrder(all.filter((r) => !r.rests));
  const shown = alone ? over : over.slice(0, SHOWN_MAX);
  const more = over.length - shown.length;
  const by = useBeside(box, pop, shown.length);
  const aside = signing || pop === "notices" || by === null;
  useCount(shown, held || aside);
  useGiveBack(box, shown.length);

  return (
    <>
      <Aloud rows={over} />
      {shown.length ? (
        <section
          ref={box}
          className="lm-notices"
          aria-label={t("notices.name")}
          data-aside={aside ? "" : undefined}
          style={by ? { marginInlineEnd: by } : undefined}
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(!!box.current?.contains(document.activeElement))}
          onFocus={() => setHeld(true)}
          onBlur={(e) => setHeld(!!e.relatedTarget && !!box.current?.contains(e.relatedTarget as Node))}
          // the page behind it has keys of its own; Escape puts the one with the focus aside
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") e.stopPropagation();
            const id = e.key === "Escape" && (e.target as Element).closest<HTMLElement>("[data-notice]")?.dataset.notice;
            if (!id || alone) return;
            e.preventDefault();
            e.stopPropagation();
            rest(id);
          }}
        >
          <ul>
            {shown.map((r, i) => (
              <NoticeCard key={`${r.notice.id} ${r.seq}`} row={r} at={`${i} ${aside ? "hidden" : ""}`} listed={alone} />
            ))}
          </ul>
          {more && !alone ? (
            <button type="button" className="lm-nt-more" onClick={() => togglePop("notices")}>
              {t("notices.more", { n: more })}
            </button>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

/** The time of those that stand over the page, each its own. */
function useCount(shown: readonly Row[], still: boolean): void {
  const seen = useRef(new Map<number, number>());
  const now = useRef(shown);
  now.current = shown;
  const any = shown.length > 0;
  useEffect(() => {
    if (still || !any) return;
    let last = Date.now();
    const beat = setInterval(() => {
      const at = Date.now(), passed = at - last;
      last = at;
      if (document.hidden) return; // a window nobody sees has told nobody
      for (const { seq, notice } of now.current) {
        const was = seen.current.get(seq) ?? 0, is = was + passed;
        seen.current.set(seq, is);
        if (was < TOLD_MS && is >= TOLD_MS) notice.whenTold?.();
        if (notice.lasts !== undefined && is >= notice.lasts) expire(notice.id);
        else if (notice.lasts === undefined && notice.urgency === "soon" && is >= SOON_MS) rest(notice.id);
      }
    }, BEAT_MS);
    return () => clearInterval(beat);
  }, [still, any]);
}

/** How far the stack steps aside for what is open there; null when there is no room beside it. */
function useBeside(box: { readonly current: HTMLElement | null }, pop: string | null, n: number): number | null {
  const [by, setBy] = useState<number | null>(0);
  useLayoutEffect(() => {
    const el = box.current, frame = el?.parentElement;
    if (!el || !frame || !pop) return setBy(0);
    const place = () => {
      const opens = [...frame.querySelectorAll<HTMLElement>(OPENS)].map((o) => o.getBoundingClientRect()).filter((r) => r.width > 0);
      const f = frame.getBoundingClientRect(), rtl = getComputedStyle(frame).direction === "rtl";
      const edge = parseFloat(getComputedStyle(el).insetInlineEnd) || 0;
      // from the end of the window, where the stack stands, whichever side that is
      const from = (r: DOMRect) => (rtl ? [r.left - f.left, r.right - f.left] : [f.right - r.right, f.right - r.left]) as [number, number];
      const width = el.offsetWidth;
      const met = opens.map(from).filter(([near]) => near < edge + width + GAP);
      if (!met.length) return setBy(0);
      const to = Math.max(...met.map(([, far]) => far)) + GAP - edge;
      setBy(to + edge + width + GAP > f.width ? null : Math.max(0, to));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [box, pop, n]);
  return by;
}

/** The one with the focus went: the keyboard goes back to where it came from, else to the place in the bar. */
function useGiveBack(box: { readonly current: HTMLElement | null }, n: number): void {
  const from = useRef<HTMLElement | null>(null);
  const inside = useRef(false);
  useEffect(() => {
    const look = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      inside.current = !!box.current?.contains(el);
      if (!inside.current) from.current = el;
    };
    document.addEventListener("focusin", look);
    return () => document.removeEventListener("focusin", look);
  }, [box]);
  useLayoutEffect(() => {
    if (!inside.current || (document.activeElement && document.activeElement !== document.body)) return;
    inside.current = false;
    const to = from.current?.isConnected ? from.current : document.querySelector<HTMLElement>(".lm-nt-chip");
    to?.focus({ preventScroll: true });
  }, [n]);
}

/** Each is read out once as it comes, politely. */
function Aloud({ rows }: { rows: readonly Row[] }) {
  const last = useRef(0);
  const [words, setWords] = useState("");
  const newest = Math.max(0, ...rows.map((r) => r.seq));
  useEffect(() => {
    if (!newest) return setWords("");
    if (newest <= last.current) return;
    const fresh = rows.filter((r) => r.seq > last.current).sort((a, b) => a.seq - b.seq);
    last.current = newest;
    setWords(
      fresh
        .map(({ notice }) => {
          const under = notice.detail?.();
          return typeof under === "string" ? `${notice.words()} ${under}` : notice.words();
        })
        .join(" "),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each that comes, in the words it came with
  }, [newest]);
  return (
    <p className="lm-nt-aloud" aria-live="polite" aria-atomic="true">
      {words}
    </p>
  );
}
