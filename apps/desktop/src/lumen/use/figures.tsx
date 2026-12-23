// The figures a report part draws in a blueprint's panel (golden-walks "Figures in panels"): a graph of
// work with the chain that sets the date, a gauge on its own range, an evidence matrix, a map of places
// and a gallery of the project's pictures, and a trend's rows. Every figure is the daemon's
// (report/compute.py): a renderer draws and says it, at the same three layers as every part:
// - L0: the figure in the panel, nothing cut mid-word;
// - L1: the column says how it was read and lists all of its data;
// - L2: the record behind a row, through RecordCard.
// A time, number or place axis is data and keeps left to right under Arabic (`direction="ltr"` on the
// SVG, `dir="ltr"` on the map); a matrix's rows and a gallery's frames mirror with the page. Nothing is
// fetched from outside: a picture is read from the project's files on this computer.

import { useEffect, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Binding, Block, BlockValue, GalleryFrame, GaugeValue, GraphNode, GraphValue, MapPlace, MatrixCell, MatrixValue, RecordItem, TrendRow } from "../../lib/contract";
import { t, type MessageKey } from "../locale/t";
import { drill } from "../shell/state";
import type { BlockRenderer } from "../shell/types";
import { Line, type Box } from "./charts";
import { usePart } from "./context";
import { FitLine, FitList, useSize } from "./fit";
import { bindingWords, compact, day, figure, leftOut, num, wordOf } from "./format";
import { Column, Figure, FROM, Glance, LeftOut, useFocused } from "./pieces";
import { EvidenceRows, RecordCard, Said, useLoad } from "./records";

// ---------- shared ----------

/** L2 for a figure that knows only its record's id: the record as it stands, with every revision. */
function RecordOf({ id }: { id: string }) {
  const [load, retry] = useLoad<RecordItem[]>(id, () => api.recordHistory(id), t("use.history.problem"));
  return (
    <Said load={load} retry={retry}>
      {(rows) => (rows.length ? <RecordCard record={rows[rows.length - 1]!} /> : null)}
    </Said>
  );
}

/** A row of a figure's column that opens its record (L2). */
function Row({ name, meta, value, id, dataRef }: { name: string; meta?: string; value?: string; id: string; dataRef?: string }) {
  const { panelId } = usePart();
  return (
    <button type="button" className="lm-row" title={meta ? `${name} · ${meta}` : name} data-ref={dataRef ?? name} onClick={() => drill(name, <RecordOf id={id} />, panelId)}>
      <span>
        <b dir="auto">{name}</b>
        {meta ? <small>{meta}</small> : null}
      </span>
      {value ? <span className="lm-u-mono">{value}</span> : <i className="lm-chev" aria-hidden="true" />}
    </button>
  );
}

let pen: CanvasRenderingContext2D | null | undefined;

/** How wide a name is drawn at the graph's label (12 px, weight 500), measured; null where nothing can
 *  measure (a test's document), so the caller estimates by characters. */
function widthOf(text: string): number | null {
  if (pen === undefined) {
    pen = null;
    if (typeof navigator !== "undefined" && !/jsdom/i.test(navigator.userAgent)) {
      pen = document.createElement("canvas").getContext("2d");
      const at = document.querySelector("[data-lumen]") ?? document.documentElement;
      if (pen) pen.font = `500 12px ${getComputedStyle(at).getPropertyValue("--lm-sans").trim() || "sans-serif"}`;
    }
  }
  return pen ? pen.measureText(text).width : null;
}

/** A name that fits `room` pixels: whole, or cut at a word's end with an ellipsis; "" when not even its
 *  first word fits. */
export function nameTo(text: string, room: number): string {
  const whole = widthOf(text);
  if (whole === null) return wordsTo(text, Math.max(4, Math.floor(room / 6.8)));
  if (whole <= room) return text;
  let out = "";
  for (const word of text.split(/\s+/)) {
    const next = out ? `${out} ${word}` : word;
    if ((widthOf(`${next}…`) ?? Infinity) > room) break;
    out = next;
  }
  return out ? `${out}…` : "";
}

/** Words cut at a word's end to about `chars` characters, with an ellipsis when any were left out. */
export function wordsTo(text: string, chars: number): string {
  if (text.length <= chars) return text;
  const words = text.split(/\s+/);
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > chars - 1) break;
    out = next;
  }
  return out ? `${out}…` : "";
}

// ---------- graph ----------

const STATE_WORD: Record<GraphNode["state"], MessageKey> = {
  open: "figures.graph.open",
  late: "figures.graph.late",
  done: "figures.graph.done",
  dropped: "figures.graph.dropped",
};

/** The chain that sets the date, from its first piece to its last, as the daemon marked it. */
function chainOf(g: GraphValue): GraphNode[] {
  const on = g.nodes.filter((n) => n.critical);
  const steps = g.edges.filter((e) => e.critical);
  const first = on.find((n) => !steps.some((e) => e.to === n.key));
  const out: GraphNode[] = [];
  let at = first;
  while (at && !out.includes(at)) {
    out.push(at);
    const next = steps.find((e) => e.from === at!.key)?.to;
    at = on.find((n) => n.key === next);
  }
  return out;
}

/** Each piece's layer: the longest run of pieces it waits on (a piece that waits on none is layer 0). */
export function layersOf(g: GraphValue): Map<string, number> {
  const depth = new Map(g.nodes.map((n) => [n.key, 0]));
  for (let pass = 0; pass < g.nodes.length; pass++) {
    let moved = false;
    for (const e of g.edges) {
      const d = (depth.get(e.from) ?? 0) + 1;
      if (depth.has(e.to) && d > depth.get(e.to)!) {
        depth.set(e.to, d);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return depth;
}

/** The pieces of work and what each waits on, laid out in layers along the panel's longer side. */
export function Web({ graph, size, name, detail = false }: { graph: GraphValue; size: Box; name: string; detail?: boolean }) {
  const { panelId } = usePart();
  const w = Math.max(80, size.w);
  const h = Math.max(60, size.h);
  const depth = layersOf(graph);
  const layers: GraphNode[][] = [];
  for (const n of graph.nodes) (layers[depth.get(n.key) ?? 0] ??= []).push(n);
  const tall = h > w * 1.1;
  const across = layers.length;
  const widest = Math.max(1, ...layers.map((l) => l?.length ?? 0));
  const along = tall ? h : w;
  const side = tall ? w : h;
  const cellAlong = along / across;
  const cellSide = side / widest;
  const r = Math.max(7, Math.min(15, cellAlong * 0.16, cellSide * 0.2));
  const labelRoom = tall ? cellSide : cellAlong;
  const room = labelRoom - 10; // its halo, and a little air between two names
  // a name sits under its disc: where the next disc down would stand on it, the discs go unnamed (each keeps its title)
  const below = tall ? cellAlong : widest > 1 ? cellSide : side;
  const named = detail || below >= 2 * r + 34;
  const showDue = named && (detail || below >= 2 * r + 50);
  const lift = named ? 10 : 0;
  const at = new Map<string, [number, number]>();
  layers.forEach((layer, i) => {
    (layer ?? []).forEach((n, j) => {
      const a = (i + 0.5) * cellAlong - (tall ? lift : 0);
      const s = ((j + 0.5) * side) / (layer?.length ?? 1);
      at.set(n.key, tall ? [s, a] : [a, s - lift]);
    });
  });
  const say = (n: GraphNode) =>
    t("figures.graph.node", { name: n.label, state: t(STATE_WORD[n.state]), due: n.due ? day(n.due) : t("use.blank") }) + (n.critical ? ` · ${t("figures.graph.sets")}` : "");
  return (
    <svg className="lm-u-chart lm-f-web" direction="ltr" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("figures.graph.aria", { name, n: graph.nodes.length })}>
      <g className="lm-f-edges">
        {graph.edges.map((e) => {
          const a = at.get(e.from);
          const b = at.get(e.to);
          if (!a || !b) return null;
          const d = tall ? `M${a[0]},${a[1]} C${a[0]},${(a[1] + b[1]) / 2} ${b[0]},${(a[1] + b[1]) / 2} ${b[0]},${b[1]}` : `M${a[0]},${a[1]} C${(a[0] + b[0]) / 2},${a[1]} ${(a[0] + b[0]) / 2},${b[1]} ${b[0]},${b[1]}`;
          return <path key={`${e.from}-${e.to}`} d={d} pathLength={100} data-crit={e.critical ? "" : undefined} />;
        })}
      </g>
      {graph.nodes.map((n) => {
        const p = at.get(n.key);
        if (!p) return null;
        const label = named ? nameTo(n.label, room) : "";
        return (
          <g
            key={n.key}
            className="lm-f-node"
            data-state={n.state}
            data-crit={n.critical ? "" : undefined}
            transform={`translate(${p[0].toFixed(1)},${p[1].toFixed(1)})`}
            role="button"
            tabIndex={0}
            data-ref={say(n)}
            onClick={() => drill(n.label, <RecordOf id={n.record_id} />, panelId)}
            onKeyDown={(e) => (e.key === "Enter" ? drill(n.label, <RecordOf id={n.record_id} />, panelId) : undefined)}
          >
            <title>{say(n)}</title>
            <circle className="lm-f-disc" r={r} />
            {n.state === "done" ? (
              <path className="lm-f-tick" d={`M${-r * 0.4},0 L${-r * 0.1},${r * 0.3} L${r * 0.45},${-r * 0.35}`} />
            ) : null}
            {label ? (
              <text className="lm-f-name" y={r + 15} textAnchor="middle">
                {label}
              </text>
            ) : null}
            {showDue && label && n.due && n.state !== "done" && n.state !== "dropped" ? (
              <text className="lm-f-when" y={r + 30} textAnchor="middle">
                {t("figures.graph.about", { day: day(n.due) })}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function GraphBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const g = value?.graph;
  if (!g) return null;
  const chain = chainOf(g);
  const end = chain[chain.length - 1];
  const open = g.nodes.filter((n) => n.state === "open" || n.state === "late").length;
  const fig = end?.due ? t("figures.graph.about", { day: day(end.due) }) : num(open);
  const line = chain[0] ? t("figures.graph.line", { name: chain[0].label }) : t("figures.graph.none", { n: open });
  return <Glance figure={fig} title={block.title} line={line} graphic={(size) => <Web graph={g} size={size} name={block.title} />} />;
}

function GraphMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const g = value?.graph;
  if (!g) return null;
  const chain = chainOf(g);
  const count = (s: GraphNode["state"]) => num(g.nodes.filter((n) => n.state === s).length);
  const rest = g.nodes.filter((n) => !n.critical);
  const row = (n: GraphNode) => (
    <Row key={n.key} id={n.record_id} name={n.label} meta={[t(STATE_WORD[n.state]), n.due ? day(n.due) : ""].filter(Boolean).join(" · ")} dataRef={t("use.records.ref", { kind: t(STATE_WORD[n.state]), name: n.label })} />
  );
  return (
    <Column
      lead={t("figures.graph.lead", { n: g.nodes.length, what: bindingWords(block.binding) ?? "" })}
      stats={[
        [t("figures.graph.open"), count("open")],
        [t("figures.graph.late"), count("late")],
        [t("figures.graph.done"), count("done")],
        [t("figures.graph.onChain"), num(chain.length)],
      ]}
      from={FROM()}
    >
      {chain.length ? (
        <section className="lm-records">
          <h5>{t("figures.graph.chain")}</h5>
          <div className="lm-rows">{chain.map(row)}</div>
        </section>
      ) : null}
      {rest.length ? (
        <section className="lm-records">
          <h5>{t("figures.graph.rest")}</h5>
          <div className="lm-rows">{rest.map(row)}</div>
        </section>
      ) : null}
      {g.more ? <p className="lm-from">{t("figures.more", { n: g.more })}</p> : null}
    </Column>
  );
}

// ---------- gauge ----------

const SWEEP = 270;

/** A point on the ring at `share` (0 to 1) of its sweep, which opens at the bottom. */
function onRing(cx: number, cy: number, r: number, share: number): [number, number] {
  const deg = 135 + SWEEP * Math.max(0, Math.min(1, share));
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const [x1, y1] = onRing(cx, cy, r, from);
  const [x2, y2] = onRing(cx, cy, r, to);
  const large = (to - from) * SWEEP > 180 ? 1 : 0;
  return `M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 ${large} 1 ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

/** The value on its ring between its two ends, with the first reading marked when there is one. */
export function Dial({ gauge, unit, word, size, name }: { gauge: GaugeValue; unit?: string; word?: string; size: Box; name: string }) {
  const d = Math.max(40, Math.min(size.w, size.h));
  const r = d / 2 - 8;
  const c = d / 2;
  const span = gauge.high - gauge.low || 1;
  const share = (v: number) => (v - gauge.low) / span;
  const f = (v: number) => figure(v, unit, word);
  const mark = gauge.first !== undefined ? onRing(c, c, r, share(gauge.first)) : null;
  return (
    <svg className="lm-u-chart lm-f-dial" direction="ltr" width={d} height={d} viewBox={`0 0 ${d} ${d}`} role="img" aria-label={t("figures.gauge.aria", { name, value: f(gauge.value), low: f(gauge.low), high: f(gauge.high) })}>
      <path className="lm-f-track" d={arc(c, c, r, 0, 1)} />
      {share(gauge.value) > 0.001 ? <path className="lm-f-value" d={arc(c, c, r, 0, share(gauge.value))} pathLength={100} data-ref={t("use.figure.ref", { name, value: f(gauge.value) })} /> : null}
      {mark ? (
        <circle className="lm-f-first" cx={mark[0]} cy={mark[1]} r={4} data-ref={t("figures.gauge.first", { value: f(gauge.first!) })}>
          <title>{t("figures.gauge.first", { value: f(gauge.first!) })}</title>
        </circle>
      ) : null}
    </svg>
  );
}

function GaugeBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const g = value?.gauge;
  if (!g) return null;
  const word = wordOf(block.config);
  const f = (v: number) => figure(v, value?.unit, word);
  const range = t("figures.gauge.line", { low: f(g.low), high: f(g.high) });
  const line = g.first !== undefined ? `${range} · ${t("figures.gauge.first", { value: f(g.first) })}` : range;
  return (
    <Sized>
      {(size) => {
        // beside its words in a wide panel, above them in a tall one; the figure stands inside a ring with room for it
        const across = size.w >= size.h * 1.25;
        const d = Math.max(40, Math.floor(across ? Math.min(size.h, size.w * 0.45, 220) : Math.min(size.w, size.h - 44, 220)));
        const inside = d >= 120;
        return (
          <div className="lm-f-gauge" data-across={across ? "" : undefined}>
            <div className="lm-f-ring" style={{ inlineSize: d, blockSize: d }}>
              <Dial gauge={g} unit={value?.unit} word={word} size={{ w: d, h: d }} name={block.title} />
              {inside ? (
                <div className="lm-f-in">
                  <Figure text={f(g.value)} title={block.title} />
                </div>
              ) : null}
            </div>
            <div className="lm-u-said lm-f-gsaid">
              {inside ? null : <Figure text={f(g.value)} title={block.title} />}
              <FitLine text={line} />
            </div>
          </div>
        );
      }}
    </Sized>
  );
}

function GaugeMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const g = value?.gauge;
  if (!g) return null;
  const word = wordOf(block.config);
  const f = (v: number) => figure(v, value?.unit, word);
  const counted = block.binding?.agg === "count";
  const whole = block.config?.of as Binding | undefined;
  const stats: [string, string][] = [
    [t("figures.gauge.now"), f(g.value)],
    [t("figures.gauge.low"), f(g.low)],
    [t("figures.gauge.high"), f(g.high)],
  ];
  if (g.first !== undefined) stats.push([t("figures.gauge.firstWord"), f(g.first)]);
  if (!counted) stats.push([t("figures.gauge.readings"), num(g.n)]);
  return (
    <Column lead={t(counted ? "figures.gauge.leadCount" : value?.unit === "percent" ? "figures.gauge.leadPercent" : "figures.gauge.lead", { what: bindingWords(block.binding) ?? "", whole: bindingWords(whole) ?? "" })} stats={stats} from={FROM()}>
      {block.binding ? <EvidenceRows binding={block.binding} word={word} /> : null}
      {whole ? <EvidenceRows binding={whole} heading={t("figures.gauge.whole")} /> : null}
    </Column>
  );
}

// ---------- evidence matrix ----------

const HOLDS: Record<MatrixCell["holds"], MessageKey> = { shown: "figures.matrix.shown", said: "figures.matrix.said", missing: "figures.matrix.missing" };

function Mark({ holds }: { holds: MatrixCell["holds"] | undefined }) {
  return <i className="lm-f-mark" data-holds={holds ?? "none"} aria-hidden="true" />;
}

/** Sources down, claims across; each cell how the source bears the claim out, opening its record. */
export function Grid({ matrix, quotes = false }: { matrix: MatrixValue; quotes?: boolean }) {
  const { panelId } = usePart();
  const cell = (s: string, c: string) => matrix.cells.find((x) => x.source === s && x.claim === c);
  return (
    <div className="lm-f-grid" style={{ gridTemplateColumns: `minmax(5em, max-content) repeat(${matrix.claims.length}, minmax(3.2em, 1fr))` }} role="table" aria-label={t("figures.matrix.aria", { n: matrix.sources.length, m: matrix.claims.length })}>
      <span role="columnheader" />
      {matrix.claims.map((c) => (
        <span key={c} className="lm-f-claim" role="columnheader" title={c} dir="auto">
          {c}
          <small>{t("figures.matrix.count", { n: num(matrix.cells.filter((x) => x.claim === c && x.holds === "shown").length) })}</small>
        </span>
      ))}
      {matrix.sources.map((s) => (
        <div key={s} className="lm-f-grow" role="row">
          <span className="lm-f-source" role="rowheader" title={s} dir="auto">
            {s}
          </span>
          {matrix.claims.map((c) => {
            const x = cell(s, c);
            const said = `${s} · ${c}: ${x ? t(HOLDS[x.holds]) : t("figures.matrix.none")}${x?.quote ? ` · “${x.quote}”` : ""}`;
            return x ? (
              <button key={c} type="button" className="lm-f-cell" role="cell" title={said} data-ref={said} onClick={() => drill(`${s} · ${c}`, <RecordOf id={x.record_id} />, panelId)}>
                <Mark holds={x.holds} />
                {quotes && x.quote ? <small dir="auto">{x.quote}</small> : null}
              </button>
            ) : (
              <span key={c} className="lm-f-cell" role="cell" title={said}>
                <Mark holds={undefined} />
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Legend() {
  return (
    <div className="lm-f-legend">
      {(["shown", "said", "missing"] as const).map((h) => (
        <span key={h}>
          <Mark holds={h} />
          {t(HOLDS[h])}
        </span>
      ))}
    </div>
  );
}

function MatrixBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const m = value?.matrix;
  if (!m) return null;
  return (
    <div className="lm-f-matrix" aria-label={block.title}>
      <Grid matrix={m} />
      <Legend />
    </div>
  );
}

function MatrixMore({ value }: { block: Block; value: BlockValue | undefined }) {
  const m = value?.matrix;
  if (!m) return null;
  const n = (h: MatrixCell["holds"]) => num(m.cells.filter((c) => c.holds === h).length);
  return (
    <Column
      lead={t("figures.matrix.lead", { n: m.sources.length, m: m.claims.length })}
      stats={[
        [t("figures.matrix.shown"), n("shown")],
        [t("figures.matrix.said"), n("said")],
        [t("figures.matrix.missing"), n("missing")],
      ]}
      from={FROM()}
    >
      <section className="lm-records">
        <h5>{t("figures.matrix.quotes")}</h5>
        <div className="lm-rows">
          {m.cells.map((c) => (
            <Row key={c.record_id} id={c.record_id} name={`${c.source} · ${c.claim}`} meta={[t(HOLDS[c.holds]), c.quote ? `“${c.quote}”` : "", c.where ?? ""].filter(Boolean).join(" · ")} />
          ))}
        </div>
      </section>
      {m.more ? <p className="lm-from">{t("figures.more", { n: m.more })}</p> : null}
    </Column>
  );
}

// ---------- map ----------

/** A round distance for a scale bar of about a fifth of `km`. */
export function scaleOf(km: number): { km: number; text: string } {
  const want = km / 5;
  const steps = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
  const pick = steps.reduce((a, s) => (Math.abs(s - want) < Math.abs(a - want) ? s : a), steps[0]!);
  return { km: pick, text: pick < 1 ? t("figures.map.metres", { n: num(pick * 1000) }) : t("figures.map.km", { n: num(pick) }) };
}

/** Places on a plain projection whose scale comes from the readings: no streets, no outside tiles. */
export function Places({ map, unit, word, size, name, pills }: { map: { places: MapPlace[] }; unit?: string; word?: string; size: Box; name: string; pills?: boolean }) {
  const { panelId } = usePart();
  const w = Math.max(80, size.w);
  const h = Math.max(60, size.h);
  const pts = map.places;
  const lats = pts.map((p) => p.lat);
  const lons = pts.map((p) => p.lon);
  const mid = ((Math.min(...lats) + Math.max(...lats)) / 2) * (Math.PI / 180);
  const kx = Math.cos(mid);
  const spanX = (Math.max(...lons) - Math.min(...lons)) * kx || 0.01;
  const spanY = Math.max(...lats) - Math.min(...lats) || 0.01;
  const pad = 26;
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2 - 18) / spanY);
  const x0 = (w - spanX * scale) / 2;
  const y0 = (h - 18 - spanY * scale) / 2;
  const xy = (p: MapPlace): [number, number] => [x0 + (p.lon - Math.min(...lons)) * kx * scale, y0 + (Math.max(...lats) - p.lat) * scale];
  const vs = pts.map((p) => p.value);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const roomy = pills ?? (w * h) / Math.max(1, pts.length) > 5200;
  const km = (w / scale) * 111.32; // the panel's width in kilometres
  const bar = scaleOf(km);
  const barW = (bar.km / 111.32) * scale;
  const say = (p: MapPlace) => `${p.label ?? t("figures.map.place")}: ${figure(p.value, unit, word)}`;
  // a pill where it stands clear of the pills already drawn, a dot where it would cover one
  const drawn: [number, number, number][] = [];
  const pill = new Set<string>();
  if (roomy)
    for (const p of pts) {
      const [x, y] = xy(p);
      const half = (compact(p.value).length * 7.6 + 14) / 2;
      if (drawn.every(([ox, oy, oh]) => Math.abs(ox - x) > half + oh + 2 || Math.abs(oy - y) > 24)) {
        drawn.push([x, y, half]);
        pill.add(p.record_id);
      }
    }
  return (
    <svg className="lm-u-chart lm-f-map" direction="ltr" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("figures.map.aria", { name, n: pts.length })}>
      <rect className="lm-f-ground" x={1} y={1} width={w - 2} height={h - 2} rx={10} />
      {pts.map((p) => {
        const [x, y] = xy(p);
        const k = hi > lo ? (p.value - lo) / (hi - lo) : 0.5;
        const text = compact(p.value);
        const pw = text.length * 7.6 + 14;
        return (
          <g key={p.record_id} className="lm-f-place" transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`} role="button" tabIndex={0} data-ref={say(p)} style={{ ["--k" as string]: k.toFixed(2) }} onClick={() => drill(p.label ?? say(p), <RecordOf id={p.record_id} />, panelId)}>
            <title>{say(p)}</title>
            {pill.has(p.record_id) ? (
              <>
                <rect className="lm-f-pill" x={-pw / 2} y={-11} width={pw} height={22} rx={11} />
                <text className="lm-f-pilltext" y={5} textAnchor="middle">
                  {text}
                </text>
              </>
            ) : (
              <circle className="lm-f-dot" r={5} />
            )}
          </g>
        );
      })}
      <g className="lm-f-scale" transform={`translate(${12},${h - 12})`}>
        <path d={`M0,-5 V0 H${barW.toFixed(1)} V-5`} />
        <text x={barW + 6} y={0}>
          {bar.text}
        </text>
      </g>
    </svg>
  );
}

function MapBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const m = value?.map;
  if (!m) return null;
  const word = wordOf(block.config);
  const vs = m.places.map((p) => p.value);
  const line = t("figures.map.line", { low: figure(Math.min(...vs), value?.unit, word), high: figure(Math.max(...vs), value?.unit, word) });
  return (
    <div className="lm-f-mapped">
      <div className="lm-u-said">
        <Figure text={num(m.places.length)} title={block.title} />
        <FitLine text={line} />
      </div>
      <Sized>{(size) => <Places map={m} unit={value?.unit} word={word} size={size} name={block.title} />}</Sized>
    </div>
  );
}

function MapMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const m = value?.map;
  if (!m) return null;
  const word = wordOf(block.config);
  const vs = m.places.map((p) => p.value);
  const f = (v: number) => figure(v, value?.unit, word);
  const stats: [string, string][] = [
    [t("figures.map.places"), num(m.places.length)],
    [t("figures.gauge.low"), f(Math.min(...vs))],
    [t("figures.gauge.high"), f(Math.max(...vs))],
  ];
  if (m.unplaced) stats.push([t("figures.map.unplaced"), num(m.unplaced)]);
  return (
    <Column lead={t("figures.map.lead")} stats={stats} from={FROM()}>
      <section className="lm-records">
        <h5>{t("figures.map.places")}</h5>
        <div className="lm-rows">
          {[...m.places]
            .sort((a, b) => a.value - b.value)
            .map((p) => (
              <Row key={p.record_id} id={p.record_id} name={p.label ?? t("figures.map.place")} value={f(p.value)} />
            ))}
        </div>
      </section>
      {m.more ? <p className="lm-from">{t("figures.more", { n: m.more })}</p> : null}
    </Column>
  );
}

/** The room a graphic takes in its box, measured. */
function Sized({ children }: { children: (size: Box) => ReactNode }) {
  const [ref, size] = useSize<HTMLDivElement>({ w: 320, h: 160 });
  return (
    <div ref={ref} className="lm-u-graphic lm-f-room">
      {children(size)}
    </div>
  );
}

// ---------- gallery ----------

const urls = new Map<string, Promise<string | null>>();

/** A picture of the project's, read from its files on this computer; null until read, or when refused. */
function usePicture(spaceId: string, fileId: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const key = `${spaceId}/${fileId}`;
    let got = urls.get(key);
    if (!got) {
      got = api.spaceFile(spaceId, fileId).then(
        (blob) => URL.createObjectURL(blob),
        () => null,
      );
      urls.set(key, got);
      void got.then((u) => u ?? urls.delete(key)); // a refusal is asked again next time
    }
    let live = true;
    void got.then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [spaceId, fileId]);
  return url;
}

function Frame({ frame }: { frame: GalleryFrame }) {
  const { spaceId, panelId } = usePart();
  const url = usePicture(spaceId, frame.file_id);
  const words = frame.caption ?? frame.name;
  const look = () => drill(words, <FrameRecord frame={frame} spaceId={spaceId} />, panelId);
  return (
    <figure className="lm-f-frame">
      <button type="button" className="lm-f-pic" onClick={look} data-ref={t("figures.gallery.ref", { name: words })} title={words}>
        {url ? <img src={url} alt={words} draggable={false} /> : <span className="lm-f-plate" aria-hidden="true" />}
      </button>
      <figcaption>
        <FitLine text={words} />
      </figcaption>
    </figure>
  );
}

/** Drawn in the record's layer, outside the part, so it is handed its project. */
function FrameRecord({ frame, spaceId }: { frame: GalleryFrame; spaceId: string }) {
  const url = usePicture(spaceId, frame.file_id);
  const words = frame.caption ?? frame.name;
  return (
    <>
      {url ? <img className="lm-f-big" src={url} alt={words} /> : null}
      <RecordOf id={frame.record_id} />
    </>
  );
}

function FrameRow({ frame }: { frame: GalleryFrame }) {
  const { spaceId, panelId } = usePart();
  const words = frame.caption ?? frame.name;
  return (
    <button type="button" className="lm-row" onClick={() => drill(words, <FrameRecord frame={frame} spaceId={spaceId} />, panelId)} data-ref={t("figures.gallery.ref", { name: words })} title={words}>
      <span>
        <b dir="auto">{words}</b>
        <small dir="auto">{frame.name}</small>
      </span>
      <i className="lm-chev" aria-hidden="true" />
    </button>
  );
}

function GalleryBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const g = value?.gallery;
  if (!g) return null;
  return (
    <div className="lm-f-gallery" style={{ gridTemplateColumns: `repeat(${Math.min(g.frames.length, 4)}, minmax(0, 1fr))` }} aria-label={block.title}>
      {g.frames.slice(0, 4).map((f) => (
        <Frame key={f.record_id} frame={f} />
      ))}
    </div>
  );
}

function GalleryMore({ value }: { block: Block; value: BlockValue | undefined }) {
  const g = value?.gallery;
  if (!g) return null;
  const stats: [string, string][] = [[t("figures.gallery.pictures"), num(g.frames.length)]];
  if (g.other) stats.push([t("figures.gallery.other"), num(g.other)]);
  return (
    <Column lead={t("figures.gallery.lead", { n: g.frames.length })} stats={stats} from={t("figures.gallery.from")}>
      <section className="lm-records">
        <h5>{t("figures.gallery.pictures")}</h5>
        <div className="lm-rows">
          {g.frames.map((f) => (
            <FrameRow key={f.record_id} frame={f} />
          ))}
        </div>
      </section>
      {g.more ? <p className="lm-from">{t("figures.more", { n: g.more })}</p> : null}
    </Column>
  );
}

// ---------- a trend's rows ----------

function SignalRow({ row, word, name }: { row: TrendRow; word?: string; name: string }) {
  const [ref, size] = useSize<HTMLSpanElement>({ w: 90, h: 24 });
  const last = row.series[row.series.length - 1];
  const first = row.series[0];
  const said = last ? t("figures.rows.ref", { name: row.label, value: figure(last.v, row.unit, word) }) : row.label;
  return (
    <div className="lm-f-sig" data-ref={said} title={first && last ? `${row.label} · ${day(first.t)}–${day(last.t)}` : row.label}>
      <FitLine text={row.label} className="lm-u-line lm-f-siglabel" />
      <span ref={ref} className="lm-f-spark">
        {row.series.length > 1 ? <Line points={row.series} unit={row.unit} word={word} size={size} name={`${name} · ${row.label}`} /> : null}
      </span>
      <b className="lm-u-mono" dir="ltr">
        {last ? figure(last.v, row.unit, word) : t("use.blank")}
      </b>
    </div>
  );
}

export function RowsBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const rows = value?.rows ?? [];
  const word = wordOf(block.config);
  return (
    <div className="lm-u-items">
      <FitList className="lm-u-fit lm-f-sigs" label={block.title}>
        {rows.map((r) => (
          <SignalRow key={r.label} row={r} word={word} name={block.title} />
        ))}
      </FitList>
      {value?.apart?.length ? <FitLine text={leftOut(value).join(" · ")} /> : null}
    </div>
  );
}

export function RowsMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const rows = value?.rows ?? [];
  const word = wordOf(block.config);
  const subs = (block.config?.rows as { label: string; binding: Binding }[] | undefined) ?? [];
  const focused = useFocused();
  return (
    <Column
      lead={t("figures.rows.lead", { n: rows.length })}
      stats={rows.map((r) => {
        const last = r.series[r.series.length - 1];
        return [r.label, last ? figure(last.v, r.unit, word) : t("use.blank")] as [string, string];
      })}
      from={FROM()}
    >
      <LeftOut value={value} />
      {focused
        ? subs.map((s) => <EvidenceRows key={s.label} binding={s.binding} heading={s.label} word={word} />)
        : null}
    </Column>
  );
}

// ---------- the renderers ----------

const subOf: Record<"graph" | "gauge" | "matrix" | "map" | "gallery", (b: Block, v: BlockValue | undefined) => string | undefined> = {
  graph: (b, v) => (v?.graph ? t("figures.graph.sub", { n: v.graph.nodes.length }) : bindingWords(b.binding)),
  gauge: (b) => bindingWords(b.binding),
  matrix: (_b, v) => (v?.matrix ? t("figures.matrix.sub", { n: v.matrix.sources.length, m: v.matrix.claims.length }) : undefined),
  map: (b) => bindingWords(b.binding),
  gallery: (_b, v) => (v?.gallery ? t("figures.gallery.sub", { n: v.gallery.frames.length }) : undefined),
};

const of = (kind: keyof typeof subOf, Body: (p: { block: Block; value: BlockValue | undefined }) => ReactNode, More: (p: { block: Block; value: BlockValue | undefined }) => ReactNode): BlockRenderer => ({
  body: (block, value) => <Body block={block} value={value} />,
  more: (block, value) => <More block={block} value={value} />,
  sub: subOf[kind],
});

export const FIGURES = {
  graph: of("graph", GraphBody, GraphMore),
  gauge: of("gauge", GaugeBody, GaugeMore),
  matrix: of("matrix", MatrixBody, MatrixMore),
  map: of("map", MapBody, MapMore),
  gallery: of("gallery", GalleryBody, GalleryMore),
} satisfies Record<keyof typeof subOf, BlockRenderer>;

/** Whether a figure's value holds nothing to draw (its panel then says so in its own words). */
export function figureNone(block: Block, value: BlockValue): boolean | null {
  switch (block.kind) {
    case "graph":
      return !value.graph?.nodes.length;
    case "gauge":
      return !value.gauge;
    case "matrix":
      return !value.matrix?.cells.length;
    case "map":
      return !value.map?.places.length;
    case "gallery":
      return !value.gallery?.frames.length;
    case "trend":
      return block.config?.rows ? !value.rows?.some((r) => r.series.length) : null;
    default:
      return null;
  }
}
