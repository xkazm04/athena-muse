import { memo, useMemo, useRef, useState, type PointerEvent } from "react";
import { shape, type Point } from "./atlas";
import { kind, state } from "./words";

type Layout = ReturnType<typeof shape>;

const Wood = memo(function Wood({ layout }: { layout: Layout }) {
  // One path for each weight instead of a DOM element for each place.
  const strokes = ["", "", ""];
  const dots = { kept: "", open: "", empty: "", draft: "" };
  for (const { point, x, y, up } of layout) {
    const parent = layout[up]!;
    if (point !== parent.point) {
      const weight = point.end - point.first;
      const line = weight > 10 ? 2 : weight > 1 ? 1 : 0;
      const reach = parent.x + (x - parent.x) * .67;
      strokes[line] += `M${parent.x.toFixed(1)} ${parent.y.toFixed(1)}Q${reach.toFixed(1)} ${parent.y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    dots[point.state] += `M${x.toFixed(1)} ${y.toFixed(1)}h.1`;
  }
  return <g className="as-wood">
    {strokes.map((d, i) => <path key={i} d={d} opacity={.5 + .21 * i} strokeWidth={.85 + .48 * i} />)}
    {Object.entries(dots).map(([k, d]) => <path key={k} d={d} data-state={k} strokeWidth={k === "open" ? 5 : layout.length > 140 ? 2.2 : 3.6} />)}
  </g>;
});

const Markers = memo(function Markers({ layout, marks }: { layout: Layout; marks: Map<number, string> }) {
  const paths = new Map<string, { stems: string; heads: string }>();
  for (const { point, x, y } of layout) {
    const tone = marks.get(point.first);
    if (!tone) continue;
    const d = paths.get(tone) ?? { stems: "", heads: "" };
    d.stems += `M${x.toFixed(1)} 94V${y.toFixed(1)}`;
    d.heads += `M${x.toFixed(1)} ${y.toFixed(1)}h.1`;
    paths.set(tone, d);
  }
  return <>{[...paths].map(([tone, d]) => <g key={tone} data-tone={tone} className="as-marker">
    {marks.size < (tone === "here" ? 14 : 80) && <path d={d.stems} />}
    <path strokeWidth={marks.size < (tone === "here" ? 14 : 80) ? 7 : 4} d={d.heads} />
  </g>)}</>;
});

interface Props {
  points: Point[];
  largest: number;
  marks: Map<number, string>;
  active?: Point;
  hits: Point[];
  onOpen: (p: Point, select: boolean) => void;
  onSweep: (places: Point[]) => void;
}

export function Branch({ points, largest, marks, active, hits, onOpen, onSweep }: Props) {
  const layout = useMemo(() => shape(points, largest), [points, largest]);
  const [hover, setHover] = useState<Layout[number]>();
  const [range, setRange] = useState<[number, number]>();
  const down = useRef<number>();
  const hot = active && layout[active.first - points[0]!.first];
  const targets = useMemo(() => hits.map(point => ({ ...layout[point.first - points[0]!.first]!, point })), [hits, layout, points]);
  const position = (e: PointerEvent<SVGSVGElement>) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (el.matches(":dir(rtl)") ? rect.right - e.clientX : e.clientX - rect.left) / rect.width * 1000;
    const y = (e.clientY - rect.top) / rect.height * 100;
    let near = Infinity, at = layout[0]!;
    const choose = targets.length && !e.shiftKey ? targets : layout;
    for (const pos of choose) {
      const dist = ((pos.x - x) * rect.width / 1000) ** 2 + ((pos.y - y) * rect.height / 100) ** 2;
      if (dist < near) { near = dist; at = pos; }
    }
    return { at, x };
  };
  const cancel = () => { down.current = undefined; setHover(undefined); setRange(undefined); };
  return <div className="as-branch" aria-hidden="true">
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="as-tree as-flip"
      onPointerDown={e => {
        if (e.button !== 0) return;
        down.current = position(e).x;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const { x, at } = position(e);
        if (down.current !== undefined && Math.abs(x - down.current) > 10) {
          setRange([Math.min(x,down.current), Math.max(x,down.current)]);
          setHover(undefined);
        } else { setRange(undefined); setHover(at); }
      }}
      onPointerLeave={() => setHover(undefined)} onPointerCancel={cancel}
      onPointerUp={e => {
        if (down.current === undefined) return;
        const { x, at } = position(e);
        const start = down.current;
        cancel();
        if (Math.abs(x - start) <= 10) onOpen(at.point, e.shiftKey);
        else onSweep(layout.filter(v => v.x >= Math.min(x,start) && v.x <= Math.max(x,start)).map(v => v.point));
      }}>
      {hot && <path className="as-thread" d={`M${hot.x} ${hot.y}C${hot.x + 82} ${hot.y} 840 50 1020 50`} />}
      <Wood layout={layout} />
      <Markers layout={layout} marks={marks} />
      {(hover || hot) && <g className="as-hot">
        <path strokeWidth="17" opacity=".19" d={`M${(hover ?? hot)!.x} ${(hover ?? hot)!.y}h.1`} />
        <path strokeWidth="9" d={`M${(hover ?? hot)!.x} ${(hover ?? hot)!.y}h.1`} />
      </g>}
      {range && <rect x={range[0]} y="0" height="100" width={range[1]-range[0]} />}
    </svg>
    {hover && <span className="as-tip" style={{ insetInlineStart: `${hover.x/10}%` }}>
      <bdi>{hover.point.name}</bdi> · {hover.point.change ? kind[hover.point.change.how] : state[hover.point.state]}
    </span>}
  </div>;
}
