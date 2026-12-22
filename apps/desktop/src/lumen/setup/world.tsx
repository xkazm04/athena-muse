// The blueprint behind the question: Athena as the setup builds her. Each part stands where its phase puts
// it (in percent of the blueprint's area, mirrored under a right-to-left locale) and moves when the stage
// makes room for the question; wires follow the parts while they move. A part shows two rows, what it is
// and its value; anything more opens with a click (L1). Pearl and Dune draw the grid as an eight-point
// star lattice, and Dune lays dunes along its foot; both are drawn from palette tokens.

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motionStilled } from "../../ui/look";
import { t } from "../locale/t";
import { Seal, useCutTip } from "../shell/parts";
import { Mark } from "./marks";
import type { LinkDef, Mode, PartDef } from "./types";
import { useWalk } from "./walk";

/** Where a part stands now: its place beside the question first, else its place in the mode. */
export const atOf = (p: PartDef, mode: Mode, center: boolean): [number, number] | undefined => (center ? p.at[`${mode}@center`] : undefined) ?? p.at[mode];

export function World({
  mode,
  parts,
  links,
  center,
  ghost,
  view,
  onOpen,
}: {
  mode: Mode;
  parts: PartDef[];
  links: LinkDef[];
  /** The question covers the middle: parts take their places beside it. */
  center: boolean;
  /** Behind the greeting: every part dashed and quiet. */
  ghost: boolean;
  /** A larger view in place of parts (the twin's mirror). */
  view?: ReactNode;
  onOpen: (p: PartDef, el: HTMLElement) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const exposed = useWalk((s) => s.exposed);
  const pulseAt = useWalk((s) => s.pulse);
  useWalk((s) => s.pv);
  const placed = parts.map((p) => ({ p, at: atOf(p, mode, center) }));
  const shownLinks = links.filter((l) => l.modes.includes(mode));
  const sig = `${mode}|${center}|${exposed}`;
  useWires(area, svg, shownLinks, sig);
  // An answer that lands inside a larger view lights the slot it changed there.
  useEffect(() => {
    const el = pulseAt && !motionStilled() ? area.current?.querySelector<HTMLElement>(`[data-slot="${pulseAt.slot}"]`) : null;
    if (!el) return;
    el.dataset.land = "";
    const id = setTimeout(() => delete el.dataset.land, 1000);
    return () => clearTimeout(id);
  }, [pulseAt]);
  return (
    <div className="lm-su-world" data-mode={mode} data-ghost={ghost ? "" : undefined}>
      <Lattice />
      <Dunes />
      <div className="lm-su-glow" />
      <div ref={area} className="lm-su-area">
        <svg ref={svg} className="lm-su-wires" aria-hidden="true" />
        {placed.map(({ p, at }) => (
          <Part key={p.id} p={p} at={at} mode={mode} pulse={pulseAt?.slot === p.id ? pulseAt.n : 0} onOpen={onOpen} />
        ))}
        {view ? <div className="lm-su-viewbox">{view}</div> : null}
      </div>
    </div>
  );
}

/** A node's label and value; cut short by the node's width (1280 x 720), each keeps its whole as the tooltip. */
function NodeText({ label, value }: { label: string; value?: string }) {
  const small = useRef<HTMLElement>(null);
  const b = useRef<HTMLElement>(null);
  useCutTip(small, label);
  useCutTip(b, value ?? "");
  return (
    <>
      <small ref={small}>{label}</small>
      {value ? <b ref={b}>{value}</b> : null}
    </>
  );
}

function Part({ p, at, mode, pulse, onOpen }: { p: PartDef; at: [number, number] | undefined; mode: Mode; pulse: number; onOpen: (p: PartDef, el: HTMLElement) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [land, setLand] = useState(false);
  useEffect(() => {
    if (!pulse || motionStilled()) return;
    setLand(true);
    const id = setTimeout(() => setLand(false), 1100);
    return () => clearTimeout(id);
  }, [pulse]);
  const off = !at;
  const dim = !!p.ph && mode !== "all" && mode !== p.ph && !(p.also ?? []).includes(mode);
  const d = off ? null : p.draw(mode);
  const act = !!p.open && !off;
  return (
    <div
      ref={ref}
      className="lm-su-n"
      data-part={p.id}
      data-size={p.size}
      data-core={p.core ? "" : undefined}
      data-s={off ? undefined : p.state()}
      data-dim={dim ? "" : undefined}
      data-off={off ? "" : undefined}
      data-land={land ? "" : undefined}
      data-act={act ? "" : undefined}
      role={act ? "button" : undefined}
      tabIndex={act ? 0 : undefined}
      title={act ? t("setup.part.open", { name: p.title }) : undefined}
      style={at ? ({ insetInlineStart: `${at[0]}%`, insetBlockStart: `${at[1]}%`, "--lm-su-x": String(at[0]) } as CSSProperties) : undefined}
      onClick={() => act && ref.current && onOpen(p, ref.current)}
      onKeyDown={(e) => {
        if (act && ref.current && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          e.stopPropagation();
          onOpen(p, ref.current);
        }
      }}
    >
      {d ? (
        <>
          <span className="lm-su-ni">{d.mark === "seal" ? <Seal /> : <Mark id={d.mark} />}</span>
          <span className="lm-su-nt">
            <NodeText label={d.label} value={d.value} />
          </span>
          {d.extra}
        </>
      ) : null}
    </div>
  );
}

/** Wires from part to part, measured from the parts on screen; redrawn while they move. */
function useWires(area: React.RefObject<HTMLDivElement | null>, svg: React.RefObject<SVGSVGElement | null>, links: LinkDef[], sig: string) {
  const latest = useRef(links);
  latest.current = links;
  const paint = () => {
    const a = area.current;
    const s = svg.current;
    if (!a || !s) return;
    const ar = a.getBoundingClientRect();
    if (!ar.width) return;
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - ar.left, y: r.top - ar.top, w: r.width, h: r.height };
    };
    const out: string[] = [];
    for (const l of latest.current) {
      const from = a.querySelector(`[data-part="${l.from}"]:not([data-off])`);
      const to = a.querySelector(`[data-part="${l.to}"]:not([data-off])`);
      if (!from || !to) continue;
      out.push(`<path class="lm-su-w" data-s="${l.state()}" data-link="${l.id}" d="${route(box(from), box(to))}"/>`);
    }
    s.innerHTML = out.join("");
  };
  useLayoutEffect(paint);
  useEffect(() => {
    let raf = 0;
    const until = performance.now() + (motionStilled() ? 0 : 1000);
    const step = () => {
      paint();
      if (performance.now() < until) raf = requestAnimationFrame(step);
    };
    step();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => paint());
    if (ro && area.current) ro.observe(area.current);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
    // the wires follow a new arrangement; each render repaints them at once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
}

function route(A: { x: number; y: number; w: number; h: number }, B: { x: number; y: number; w: number; h: number }): string {
  const ac = { x: A.x + A.w / 2, y: A.y + A.h / 2 };
  const bc = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
  const f = (n: number) => n.toFixed(1);
  if (Math.abs(bc.x - ac.x) > Math.abs(bc.y - ac.y) * 1.2) {
    const dir = Math.sign(bc.x - ac.x) || 1;
    const x1 = dir > 0 ? A.x + A.w : A.x;
    const x2 = dir > 0 ? B.x : B.x + B.w;
    const mx = (x1 + x2) / 2;
    return `M${f(x1)},${f(ac.y)} C${f(mx)},${f(ac.y)} ${f(mx)},${f(bc.y)} ${f(x2)},${f(bc.y)}`;
  }
  const dir = Math.sign(bc.y - ac.y) || 1;
  const y1 = dir > 0 ? A.y + A.h : A.y;
  const y2 = dir > 0 ? B.y : B.y + B.h;
  const my = (y1 + y2) / 2;
  return `M${f(ac.x)},${f(y1)} C${f(ac.x)},${f(my)} ${f(bc.x)},${f(my)} ${f(bc.x)},${f(y2)}`;
}

/** The eight-point star lattice of Pearl and Dune (the prototype's looks.css pattern, 56 by 56). */
function Lattice() {
  const id = `lm-su-lattice-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg className="lm-su-lattice" aria-hidden="true">
      <defs>
        <pattern id={id} width="56" height="56" patternUnits="userSpaceOnUse">
          <path d="M14 14h28v28H14z" />
          <path d="M28 8.2 47.8 28 28 47.8 8.2 28z" />
          <path d="M0 28h8.2M47.8 28H56M28 0v8.2M28 47.8V56M0 0l14 14M56 0 42 14M0 56l14-14M56 56 42 42" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Dune's three dunes along the blueprint's foot. */
function Dunes() {
  return (
    <svg className="lm-su-dunes" viewBox="0 0 1600 240" preserveAspectRatio="none" aria-hidden="true">
      <path data-d="1" d="M0 118C220 58 430 70 650 116S1080 188 1300 120 1530 72 1600 88V240H0Z" />
      <path data-d="2" d="M0 168C260 118 520 128 770 170S1210 218 1600 148V240H0Z" />
      <path data-d="3" d="M0 212C300 178 640 184 910 210S1380 236 1600 198V240H0Z" />
    </svg>
  );
}
