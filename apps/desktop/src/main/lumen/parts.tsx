// Small pieces the Lumen preview reuses: icons, a rolling number, a sparkline, typed text and the
// press-and-hold control that stands for a signature.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { reducedMotion, typeInto } from "./stage";

const stroke = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const Icon = {
  lock: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </svg>
  ),
  send: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  ),
  layers: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4 3 9l9 5 9-5-9-5Z" />
      <path d="m3 14 9 5 9-5" />
    </svg>
  ),
  cpu: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
    </svg>
  ),
  point: (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16" {...stroke} strokeWidth="1.8">
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </svg>
  ),
  x: (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16" {...stroke} strokeWidth="1.8">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  exit: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10" />
    </svg>
  ),
};

/** Rolls to a new value over `ms`, from whatever it showed before. */
export function Count({ value, ms = 900 }: { value: number; ms?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || ms <= 0 || reducedMotion()) {
      setShown(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    // Each frame reads the clock itself: a frame's own timestamp may count from another origin.
    const frame = () => {
      const p = Math.max(0, Math.min(1, (performance.now() - t0) / ms));
      setShown(start + (value - start) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{Math.round(shown)}</>;
}

/** A small inline chart: the last 14 days against a dashed goal line. */
export function Spark({ values, w = 86, h = 22, target, tone }: { values: number[]; w?: number; h?: number; target: number; tone: "good" | "bad" }) {
  const pad = 2;
  const lo = Math.min(...values, target), hi = Math.max(...values, target);
  const x = (i: number) => pad + (i * (w - 2 * pad)) / (values.length - 1);
  const y = (v: number) => h - pad - ((v - lo) / (hi - lo || 1)) * (h - 2 * pad);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const last = values.length - 1;
  return (
    <svg className={`lx-spark lx-${tone}`} viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">
      <path className="lx-spark-area" d={`M${x(0)},${h - pad}L${pts.join("L")}L${x(last)},${h - pad}Z`} />
      <line className="lx-spark-target" x1={pad} x2={w - pad} y1={y(target)} y2={y(target)} />
      <polyline className="lx-spark-line" points={pts.join(" ")} />
      <circle className="lx-spark-dot" cx={x(last)} cy={y(values[last]!)} r="2.4" />
    </svg>
  );
}

/** Text that types itself in whenever it changes after the first paint. */
export function Typed({ text, cps = 90 }: { text: string; cps?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (first.current) {
      first.current = false;
      el.textContent = text;
      return;
    }
    const ctl = new AbortController();
    void typeInto(el, text, cps, ctl.signal);
    return () => ctl.abort();
  }, [text, cps]);
  return <span ref={ref} />;
}

/**
 * Press and hold to sign: a mouse, a finger, Enter or Space held for `ms`. Letting go early signs
 * nothing. The fill is the `--lx-p` property, 0 to 1.
 */
export function HoldButton({ ms = 1100, onDone, children }: { ms?: number; onDone: () => void; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  const raf = useRef(0);
  const [held, setHeld] = useState(false);
  const done = useRef(false);

  const paint = (p: number) => ref.current?.style.setProperty("--lx-p", String(p));
  const stop = () => {
    cancelAnimationFrame(raf.current);
    if (!done.current) paint(0);
  };
  const start = () => {
    if (done.current) return;
    const t0 = performance.now();
    const tick = () => {
      const p = Math.max(0, Math.min(1, (performance.now() - t0) / (reducedMotion() ? 1 : ms)));
      paint(p);
      if (p >= 1) {
        done.current = true;
        setHeld(true);
        onDone();
      } else raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <button
      ref={ref}
      type="button"
      className={held ? "lx-holdbtn lx-held" : "lx-holdbtn"}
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
