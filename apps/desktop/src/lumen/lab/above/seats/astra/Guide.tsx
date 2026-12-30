import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { AboveProps, Lit } from "../../design";
import { ALL, around, spotAt, type Named } from "../../round";
import { fullName } from "../../Ring";
import type { Room } from "./Proposal";
import type { Item } from "./review";
import { state, kind, w } from "./words";

interface GuideProps {
  room: Room;
  actions: AboveProps;
  lit: readonly Lit[];
  id: string | null;
  links?: { rests: string[]; waits: string[] };
  pinned: boolean;
  choose: (id: string) => void;
  close: () => void;
}

export function Guide({ room, actions, lit, id, links, pinned, choose, close }: GuideProps) {
  const { ring, cx, cy, r, spot, top, bottom, left, right } = room;
  const root = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Named[]>([]);
  const lights = id ? [id, ...links?.rests ?? [], ...links?.waits ?? []] : lit.map(l => l.id);
  const focused = lights.length > 0 && lights.length <= 26;
  const row = focused ? [...new Set(lights)] : ring.areas;
  const key = JSON.stringify(row);
  const dots = useMemo(() => [...ring.seats.values()].map(s => spotAt(s, ring.deep, { cx, cy, r }, ALL)), [ring, cx, cy, r]);
  useLayoutEffect(() => {
    const names = [...root.current!.children].map(el => {
      const id = (el as HTMLElement).dataset["of"]!;
      const seat = ring.seats.get(id)!;
      return { id, a: focused ? seat.a : (seat.from + seat.to) / 2, w: el.scrollWidth };
    });
    // Capping at the top or bottom can give two names the same y. Keep their order round the tree.
    names.sort((a, b) => Math.sin(a.a) - Math.sin(b.a));
    const h = Math.max(...[...root.current!.children].map(el => el.clientHeight), 22);
    const n = names.filter(n => Math.cos(n.a) < 0).length;
    const available = (bottom - top - 9) / Math.max(n, names.length - n, 1);
    setPositions(around(names, dots, { cx, cy, r }, { top: top + 4, bottom: bottom - 4, left: left + 12, right: right - 12 }, Math.min(h + 3, Math.max(22, available)), focused));
  }, [key, focused, dots, cx, cy, r, ring, top, bottom, left, right]);
  const focus = id ?? lit[0]?.id;
  const place = focus && ring.places.get(focus);
  // Keep the text out of the densest quarter of lit names.
  const preferLeft = !focus || spot(focus).x >= cx;
  const corners = [
    { start: preferLeft, high: true }, { start: !preferLeft, high: true },
    { start: preferLeft, high: false }, { start: !preferLeft, high: false },
  ];
  const crowd = ({ start, high }: typeof corners[number]) => positions.filter(n => n.left === start && (high ? n.y < top + 206 : n.y > bottom - 206)).length;
  const corner = corners.sort((a, b) => crowd(a) - crowd(b))[0]!;
  const extent = Math.min(342, (right - left) / 2 - r - 70);
  return <>
    {focused && <svg className="lm-above-leads" aria-hidden="true">
      {positions.filter(n => row.includes(n.id)).map(n => {
        const p = spot(n.id);
        return <line key={n.id} data-tone={lit.find(l => l.id === n.id)?.tone ?? (n.id === focus ? "you" : "soft")}
          x1={p.x} y1={p.y} x2={n.x + (n.left ? 6 : -6)} y2={n.y} />;
      })}
    </svg>}
    <div ref={root} data-dense={row.length > 18 || undefined}>
      {row.map(k => {
        const n = positions.find(n => n.id === k);
        const dir = links?.rests.includes(k) ? w.rests : links?.waits.includes(k) ? w.waits : null;
        return <button key={k} type="button" className="lm-above-name" data-of={k} data-area={!focused ? "" : undefined}
          data-area-hue="" dir="auto" style={{
            "--lm-hue": actions.design.hues[k] ?? 200,
            ...(n ? { left: n.x, top: n.y, maxWidth: (n.left ? n.x - left : right - n.x) - 12, transform: n.left ? "translate(-100%,-50%)" : "translateY(-50%)" } : { visibility: "hidden" })
          } as CSSProperties & { '--lm-hue': number }}
          onClick={() => choose(k)}>
          {dir && <small>{dir} · </small>}{focused ? fullName(ring, k) : ring.places.get(k)!.name}
        </button>;
      })}
    </div>
    {place && focused && <section className="aside" data-scroll="" style={{ left: corner.start ? left + 26 : right - extent - 26, top: corner.high ? top + 18 : bottom - 18, transform: corner.high ? undefined : "translateY(-100%)", width: extent, maxHeight: bottom - top - 36 }}>
      <h2>{place.name}</h2>
      {place.text && place.text !== place.name && <p>{place.text}</p>}
      <div className="actions">
        <button type="button" onClick={() => actions.onAbout([place.id])}>{w.about}</button>
        <button type="button" onClick={() => actions.onGo(place.id)}>{w.go}</button>
        {(pinned || lit.length > 0) && <button type="button" onClick={close}>{w.close}</button>}
      </div>
    </section>}
    {!focused && <p className="lm-above-key" style={{ insetBlockStart: bottom - 105 }} aria-hidden="true">
      {(["kept", "draft", "open", "empty"] as const).map(s => <span key={s}><i data-state={s} />{state[s]}</span>)}
    </p>}
  </>;
}

export function Tip({ room, id, item }: { room: Room; id: string; item?: Item }) {
  const { ring, top, bottom, cx } = room;
  const p = room.spot(id);
  const place = ring.places.get(id)!;
  const up = place.up ? ring.places.get(place.up) : null;
  const x = p.x > cx ? Math.min(room.right - 10, p.x - 20) : Math.max(room.left + 10, p.x + 20);
  const high = p.y > (top + bottom) / 2;
  const y = high ? Math.min(bottom - 10, p.y - 12) : Math.max(top + 10, p.y + 12);
  return <div className="lm-above-tip" role="status" data-kind={item?.how} style={{
    left: x, top: y, maxHeight: (high ? y - top : bottom - y) - 2,
    transform: `translate(${p.x > cx ? "-100%" : "0"},${high ? "-100%" : "0"})`
  }}>
    {up?.up && <small>{up.name}</small>}
    <b>{place.name}</b>
    <p>{item?.why ?? place.text}</p>
    {item ? <em>{kind[item.how]}</em> : place.state !== "kept" && <em data-state={place.state}>{state[place.state]}</em>}
  </div>;
}
