// Small pieces the shell draws: Athena's seal (three rings: resting, working, waiting), the icons, and
// press-and-hold, which stands for a signature.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { typingIn } from "../../ui/keys";
import { motionStilled } from "../../ui/look";

export type SealState = "rest" | "working" | "waiting";

/** Athena's mark on the stage: the brand, her voice, the greeting. */
export function Seal({ state = "rest", small = false }: { state?: SealState; small?: boolean }) {
  return (
    <span className="lm-seal" data-state={state} data-small={small ? "" : undefined} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {d}
  </svg>
);

export const Icon = {
  lock: svg(
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>,
  ),
  pin: svg(<path d="M9 4h6M10 4v5l-3 4h10l-3-4V4M12 13v7" />),
  stop: svg(<rect x="7" y="7" width="10" height="10" rx="2" />),
  send: svg(<path d="M12 19V5M6 11l6-6 6 6" />),
  layers: svg(
    <>
      <path d="M12 4 3 9l9 5 9-5-9-5Z" />
      <path d="m3 14 9 5 9-5" />
    </>,
  ),
  point: svg(
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </>,
  ),
  x: svg(<path d="M6 6l12 12M18 6 6 18" />),
  open: svg(<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />),
  shut: svg(<path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7" />),
  gear: svg(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
    </>,
  ),
  /** Her: a face, and the line through it. */
  avatar: svg(
    <>
      <ellipse cx="12" cy="9.5" rx="5" ry="6.2" />
      <path d="M4 9.5h16M4.5 21c1-3 3.9-4.6 7.5-4.6s6.5 1.6 7.5 4.6" />
    </>,
  ),
  reply: svg(
    <>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5Z" />
      <path d="M8.5 9h7M8.5 12h4" />
    </>,
  ),
  pages: svg(
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>,
  ),
  file: svg(<path d="M14 3H7a1.5 1.5 0 0 0-1.5 1.5v15A1.5 1.5 0 0 0 7 21h10a1.5 1.5 0 0 0 1.5-1.5V7.5L14 3Zm0 0v4.5h4.5M9 13h6M9 16.5h4" />),
  bell: svg(<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5h4" />),
  more: svg(<path d="M6 12h.01M12 12h.01M18 12h.01" />),
};

/**
 * A layer that takes the focus while it is open and gives it back when it goes: to what opened it, or to
 * `fallback` when that is gone. It takes none from a field the person types in, and gives none back when
 * the focus has moved elsewhere meanwhile.
 */
export function useKeepFocus(ref: RefObject<HTMLElement>, open: boolean, fallback?: () => HTMLElement | null): void {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!open || !node) return;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    if (!typingIn(opener)) node.focus({ preventScroll: true });
    return () => {
      const now = document.activeElement;
      if (now && now !== document.body && !node.contains(now)) return;
      const to = opener?.isConnected && !opener.closest("[inert]") ? opener : fallback?.();
      to?.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening: the opener is read then
  }, [open]);
}

/** A name cut short by its box (an ellipsis or a clamp) keeps its whole as the tooltip; read whole, it
 *  has none of its own. Measured after layout and again whenever the box changes size. */
export function useCutTip(ref: RefObject<HTMLElement>, text: string): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) el.title = text;
      else el.removeAttribute("title");
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, text]);
}

/** A short text in its own box (a label, a clamped line) that keeps its whole as the tooltip when cut. */
export function CutText({ text, className, dir }: { text: string; className: string; dir?: "auto" }) {
  const ref = useRef<HTMLSpanElement>(null);
  useCutTip(ref, text);
  return (
    <span ref={ref} className={className} dir={dir}>
      {text}
    </span>
  );
}

/**
 * Press and hold to sign: a pointer, Enter or Space held for `ms`. Letting go early signs nothing. Calm
 * or reduced motion signs on the first frame of the hold. The fill is `--lm-p`, 0 to 1.
 *
 * A hold is done once. When `onDone` answers a promise, the button arms again after it settles, if it is
 * still on screen: an action that was refused can be held again (an action that worked usually takes its
 * row away). When it answers nothing, the caller re-arms it (the sheet keys it by its tries).
 */
export function HoldButton({
  ms = 1100,
  onDone,
  disabled,
  children,
}: {
  ms?: number;
  onDone: () => void | Promise<unknown>;
  disabled?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const raf = useRef(0);
  const done = useRef(false);
  const mounted = useRef(true);
  const [held, setHeld] = useState(false);

  const paint = (p: number) => ref.current?.style.setProperty("--lm-p", String(p));
  const stop = () => {
    cancelAnimationFrame(raf.current);
    if (!done.current) paint(0);
  };
  const start = () => {
    if (done.current || disabled) return;
    const t0 = performance.now();
    const span = motionStilled() ? 1 : ms;
    const tick = () => {
      const p = Math.max(0, Math.min(1, (performance.now() - t0) / span));
      paint(p);
      if (p >= 1) {
        done.current = true;
        setHeld(true);
        const settled = onDone();
        if (settled instanceof Promise) {
          const arm = () => {
            if (!mounted.current) return;
            done.current = false;
            setHeld(false);
            paint(0);
          };
          settled.then(arm, arm);
        }
      } else raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelAnimationFrame(raf.current);
    };
  }, []);

  return (
    <button
      ref={ref}
      type="button"
      className="lm-hold"
      data-held={held ? "" : undefined}
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault();
        start();
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onBlur={stop}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={stop}
    >
      <span>{children}</span>
    </button>
  );
}
