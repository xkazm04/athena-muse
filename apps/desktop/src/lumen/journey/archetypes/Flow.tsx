// The flow archetype (FRAMEWORK §6): sources run into panels, panels into what you get. Beside the
// question it packs the panels in two columns; opened whole, in six. Links run top to bottom. It is also
// the shape any archetype falls back to, so a plan always draws.

import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { t } from "../../locale/t";
import { attr, Glyph, Lock, partTitle, SourceMark, useLeaving, useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import type { ShownPart } from "../rules";
import { motionStilled } from "../../../ui/look";

type Part = ShownPart & { gone?: boolean };

/** The data attributes every drawn part carries: the reflow and the morph find it by `data-part`. */
export function partData(p: Part, fresh: ReadonlySet<string>) {
  return {
    "data-part": p.id,
    "data-state": p.state,
    "data-pv": p.pv,
    "data-gate": p.gate ? "" : undefined,
    "data-gone": p.gone ? "" : undefined,
    "data-fresh": fresh.has(p.id) && !p.pv ? "" : undefined,
  };
}

/** A tile: its name (with a lock when it waits for a signature), its drawing, and one line. */
export function Tile({ p, fresh, style }: { p: Part; fresh: ReadonlySet<string>; style?: CSSProperties }) {
  const guess = p.state === "ghost" && !p.pv;
  return (
    <div className="jr-tile" {...partData(p, fresh)} title={partTitle(p)} style={style} data-ref={p.label}>
      <div className="jr-th">
        <b dir="auto">{p.label}</b>
        {p.gate ? <Lock /> : null}
      </div>
      <div className="jr-gl">
        <Glyph name={guess ? "question" : p.glyph} />
      </div>
      {p.detail ? <small dir="auto">{p.detail}</small> : null}
    </div>
  );
}

export function Source({ p, fresh }: { p: Part; fresh: ReadonlySet<string> }) {
  return (
    <div className="jr-src" {...partData(p, fresh)} title={partTitle(p)} data-ref={p.label}>
      <SourceMark kind={p.kind} />
      <span>
        <b dir="auto">{p.label}</b>
        {p.detail ? <small dir="auto">{p.detail}</small> : null}
      </span>
    </div>
  );
}

export function Output({ p, fresh }: { p: Part; fresh: ReadonlySet<string> }) {
  const needs = p.gate || p.state === "needs_signature";
  return (
    <div className="jr-out" {...partData(p, fresh)} data-needs={needs ? "" : undefined} title={partTitle(p)} data-ref={p.label}>
      <span>
        <b dir="auto">{p.label}</b>
        {p.detail ? <small dir="auto">{p.detail}</small> : null}
      </span>
      {needs ? <Lock title={t("journey.bp.needsYou")} /> : null}
    </div>
  );
}

/** The parts on screen by role, with the ones on their way out kept a moment. */
export function useRoles(parts: ShownPart[], preview: boolean) {
  const stilled = motionStilled();
  const all = useLeaving(parts, preview, stilled);
  return {
    sources: all.filter((p) => p.role === "source"),
    tiles: all.filter((p) => p.role === "tile"),
    outputs: all.filter((p) => p.role === "output"),
    stilled,
  };
}

/**
 * The links between parts, measured after layout inside `host` and drawn as curves from the bottom of
 * one to the top of the other. A link to a part not on screen is left out; a preview's new link is dashed.
 */
export function Links({ host, links, parts }: { host: RefObject<HTMLElement>; links: ArchetypeProps["links"]; parts: ShownPart[] }) {
  const [paths, setPaths] = useState<{ d: string; key: string; state?: string; end: [number, number] }[]>([]);
  const [box, setBox] = useState<[number, number]>([0, 0]);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const draw = () => {
      const base = el.getBoundingClientRect();
      const find = (id: string) => el.querySelector<HTMLElement>(`[data-part="${attr(id)}"]:not([data-gone])`);
      const out: typeof paths = [];
      for (const l of links) {
        const a = find(l.from);
        const b = find(l.to);
        if (!a || !b) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const x1 = ra.left + ra.width / 2 - base.left;
        const y1 = ra.bottom - base.top;
        const x2 = rb.left + rb.width / 2 - base.left;
        const y2 = rb.top - base.top;
        const k = Math.max(14, (y2 - y1) * 0.5);
        out.push({ key: `${l.from}>${l.to}`, d: `M${x1},${y1} C${x1},${y1 + k} ${x2},${y2 - k} ${x2},${y2}`, state: l.state, end: [x2, y2] });
      }
      setBox([base.width, base.height]);
      setPaths(out);
    };
    draw();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    // the reflow moves parts for a while after a change: draw again once it has settled
    const late = setTimeout(draw, 600);
    return () => {
      ro.disconnect();
      clearTimeout(late);
    };
  }, [host, links, parts]);
  return (
    <svg className="jr-links" viewBox={`0 0 ${box[0] || 1} ${box[1] || 1}`} preserveAspectRatio="none" aria-hidden="true">
      {paths.map((p) => (
        <g key={p.key} data-state={p.state}>
          <path d={p.d} pathLength={1} />
          <circle cx={p.end[0]} cy={p.end[1]} r={2.4} />
        </g>
      ))}
    </svg>
  );
}

/** Columns a tile spans: its layout's width, two by default; beside the question, one or the whole row. */
const spanOf = (p: ShownPart, narrow: boolean) => {
  const w = p.layout?.w ?? 2;
  return narrow ? (w >= 4 ? 2 : 1) : Math.max(1, Math.min(6, w));
};

/** The workspace's rows. They share the height; in the narrow wing a row never goes under its tiles'
 *  names (the wing scrolls instead, journey.css), where opened whole a tile's drawing gives way first. */
export function tileRows(rows: number, narrow: boolean): string {
  const least = narrow ? "min-content" : "0";
  return rows === 1 ? `minmax(${least}, min(100%, 230px))` : `repeat(${rows}, minmax(${least}, 1fr))`;
}

export function Flow({ parts, links, narrow, preview, fresh }: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(parts, preview);
  useReflow(host, stilled);
  const cols = narrow ? 2 : 6;
  const cells = tiles.reduce((s, p) => s + spanOf(p, narrow) * (p.layout?.h ?? 1), 0);
  const rows = Math.max(1, Math.ceil(cells / cols));
  return (
    <div ref={host} className="jr-flow" data-narrow={narrow ? "" : undefined}>
      <Links host={host} links={links} parts={parts} />
      <span className="jr-colh" data-at="in">
        {t("journey.bp.reads")}
      </span>
      <div className="jr-ins">
        {sources.map((p) => (
          <Source key={p.id} p={p} fresh={fresh} />
        ))}
        {!sources.length ? <span className="jr-none">{t("journey.bp.noSources")}</span> : null}
      </div>
      <span className="jr-colh" data-at="ws">
        {t("journey.bp.workspace")}
      </span>
      <div
        className="jr-tiles"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: tileRows(rows, narrow) }}
      >
        {tiles.map((p) => (
          <Tile key={p.id} p={p} fresh={fresh} style={{ gridColumn: `span ${spanOf(p, narrow)}`, gridRow: `span ${p.layout?.h ?? 1}` }} />
        ))}
      </div>
      <span className="jr-colh" data-at="out">
        {t("journey.bp.youGet")}
      </span>
      <div className="jr-outs">
        {outputs.map((p) => (
          <Output key={p.id} p={p} fresh={fresh} />
        ))}
      </div>
    </div>
  );
}
