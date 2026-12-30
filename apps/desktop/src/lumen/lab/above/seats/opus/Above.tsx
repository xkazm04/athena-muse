// From above, the take of `opus`: the round tree, and light in it. Something new grows on the tree, light runs from there over the
// branches to all it touches, and the tree turns like a wheel until the next place that cannot stay lies where one reads.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t } from "../../../../locale/t";
import { withAdded, type AboveProps, type Lit } from "../../design";
import { ringOf, underOf, wayOf, type Ring as Laid } from "../../round";
import { fewIn, isAll } from "./eye";
import { lightOf } from "./light";
import type { Mark } from "./paint";
import { Ring, type Hands, type Label, type Look } from "./Ring";
import { Side } from "./Side";
import { countsOf, sourceOf, stopsOf, type Kind } from "./stops";
import { W } from "./words";
import "../../above.css";
import "./opus.css";

/** More than this many lit names are a wall and no answer. */
const NAMED = 26;
const NO_MARKS: ReadonlyMap<string, Mark> = new Map();

/** What one goes through belongs to the thing on the table: another one begins anew. */
interface Walk {
  of: string | null;
  stop: number | null;
  /** The stops one has been at. */
  seen: ReadonlySet<number>;
  without: ReadonlySet<string>;
}
const fresh = (of: string | null): Walk => ({ of, stop: null, seen: new Set(), without: new Set() });

export function Above({ design, at, impact, lit, insets, onGo, onAbout, onAnswer, onTake, onLeave }: AboveProps) {
  const root = useRef<HTMLDivElement>(null);
  const hands = useRef<Hands>(null);
  const [walk, setWalk] = useState<Walk>(() => fresh(impact?.id ?? null));
  if (walk.of !== (impact?.id ?? null)) setWalk(fresh(impact?.id ?? null));
  const [over, setOver] = useState<string | null>(null);
  const [solo, setSolo] = useState<Kind | null>(null);
  const [area, setArea] = useState<string | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0, letters: 15 });
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => setRoom({ w: el.clientWidth, h: el.clientHeight, letters: parseFloat(getComputedStyle(el.querySelector(".lm-above-letters")!).fontSize) || 15 });
    read();
    if (typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const ring = useMemo(() => ringOf(impact ? withAdded(design, impact.added) : design), [design, impact]);
  const { stop, without, seen } = walk;
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const few = fewIn(room.h || 600, insets, room.letters);
  const stops = useMemo(() => (impact ? stopsOf(impact, ring, few, rtl) : []), [impact, ring, few, rtl]);
  const source = useMemo(() => (impact ? sourceOf(impact) : null), [impact]);
  const here = stop === null ? null : (stops[stop] ?? null);

  // ---------- what is lit ----------
  const kindOf = useMemo(() => {
    const out = new Map<string, Kind>(impact?.added.map((p) => [p.id, "new"]));
    for (const h of impact?.hits ?? []) if (ring.seats.has(h.id)) out.set(h.id, h.how);
    return out;
  }, [impact, ring]);
  const from = useMemo(() => (impact ? source : lit.some((l) => l.tone === "soft") && lit.filter((l) => l.tone !== "soft").length === 1 ? lit.find((l) => l.tone !== "soft")!.id : null), [impact, source, lit]);
  const ties = useMemo(() => {
    const out = new Map<string, { on: string[]; under: string[] }>();
    const of = (id: string) => out.get(id) ?? out.set(id, { on: [], under: [] }).get(id)!;
    for (const x of design.ties) {
      of(x.from).on.push(x.to);
      of(x.to).under.push(x.from);
    }
    return out;
  }, [design.ties]);
  const tied = !impact && !lit.length && over ? ties.get(over) : undefined;
  const marks = useMemo<ReadonlyMap<string, Mark>>(() => {
    if (impact) return new Map([...kindOf].map(([id, sign]): [string, Mark] => [id, { sign, source: id === source, out: without.has(id) }]));
    if (lit.length) return new Map(lit.filter((l) => ring.seats.has(l.id)).map((l): [string, Mark] => [l.id, { sign: signOf(l) }]));
    if (tied) return new Map([...tied.on.map((id): [string, Mark] => [id, { sign: "cool" }]), ...tied.under.map((id): [string, Mark] => [id, { sign: "soft" }])]);
    return NO_MARKS;
  }, [impact, kindOf, source, without, lit, ring, tied]);
  const bad = useMemo(() => new Set([...kindOf].filter(([, k]) => k === "clash").map(([id]) => id)), [kindOf]);
  const light = useMemo(() => {
    if (!from) return null;
    const own = new Set(impact?.added.map((p) => p.id));
    const to = impact ? [...kindOf.keys()].filter((id) => id !== from && !without.has(id) && !(own.has(id) && own.has(ring.places.get(id)!.up ?? ""))) : lit.filter((l) => l.id !== from).map((l) => l.id);
    return { key: impact?.id ?? from, light: lightOf(ring, from, to, bad) };
  }, [from, impact, kindOf, without, lit, ring, bad]);
  const eyes = useMemo<readonly string[] | null>(() => {
    if (impact && over && kindOf.has(over)) return [over];
    if (solo) return [...kindOf].filter(([, k]) => k === solo).map(([id]) => id);
    return here?.ids ?? null;
  }, [impact, over, kindOf, solo, here]);
  const ray = useMemo(() => {
    if (tied && over) return { key: over, light: lightOf(ring, over, [...tied.on, ...tied.under]) };
    const to = eyes?.filter((id) => !without.has(id) && id !== source);
    return impact && source && to?.length ? { key: to.join(), light: lightOf(ring, source, to, bad) } : null;
  }, [tied, over, eyes, without, impact, source, ring, bad]);
  const only = useMemo(() => (impact && eyes && source ? new Set([...eyes, source]) : null), [impact, eyes, source]);

  // ---------- the names round it: about ten ----------
  const labels = useMemo<readonly Label[]>(() => {
    const areas = (but: ReadonlySet<string>, quiet: boolean) => ring.areas.filter((id) => !but.has(id)).map((id): Label => ({ id, text: ring.places.get(id)!.name, kind: "area", quiet }));
    if (impact) {
      const row = [...bad].map((id): Label => ({ id, text: ring.places.get(id)!.name, sub: ring.places.get(ring.areaOf.get(id) ?? "")?.name, kind: "clash", quiet: without.has(id) }));
      const first: Label[] = source && !bad.has(source) ? [{ id: source, text: ring.places.get(source)!.name, kind: "source" }] : [];
      return [...first, ...row, ...areas(new Set([...bad].map((id) => ring.areaOf.get(id) ?? id)), true)];
    }
    const some = lit.filter((l) => ring.seats.has(l.id));
    if (some.length && some.length <= NAMED) return some.map((l) => ({ id: l.id, text: fullName(ring, l.id), kind: signOf(l) }));
    return areas(new Set(), false);
  }, [impact, bad, source, without, ring, lit]);
  const named = useMemo(() => (here ? new Set(here.ids.flatMap((id) => wayOf(ring, id)).filter((id) => !here.ids.includes(id))) : null), [here, ring]);

  // ---------- the hand ----------
  const look = useMemo<Look | null>(() => (here ? { ids: here.ids } : area && ring.seats.has(area) ? { ids: underOf(ring, area), whole: true } : null), [here, area, ring]);
  const to = useCallback((nth: number | null) => {
    setArea(null);
    setOver(null);
    setSolo(null);
    setWalk((w) => ({ ...w, stop: nth, seen: nth === null || !stops[nth] ? w.seen : new Set([...w.seen, nth]) }));
  }, [stops]);
  const left = stops.findIndex((_, i) => !seen.has(i));
  const rest = stops[left]?.kind ?? null;
  const next = useCallback(() => {
    if (stop === null) return to(Math.max(0, left));
    to(stops[stop + 1]?.kind === stops[stop]?.kind ? stop + 1 : null);
  }, [stop, stops, left, to]);
  const back = useCallback(() => {
    setArea(null);
    setWalk((w) => (w.stop === null ? w : { ...w, stop: null }));
  }, []);
  const all = () => {
    hands.current?.home();
    back();
  };
  const press = (id: string) => {
    const nth = stops.findIndex((s) => s.ids.includes(id));
    if (nth >= 0 && nth !== stop) return to(nth);
    if (ring.areas.includes(id) && area !== id) {
      back();
      setOver(null);
      return setArea(id);
    }
    if (kindOf.get(id) !== "new") onGo(id);
  };
  const toggle = (id: string) =>
    setWalk((w) => {
      const [out, off] = [new Set(w.without), !w.without.has(id)];
      // what hangs on a new place goes with it
      for (const x of kindOf.get(id) === "new" ? underOf(ring, id) : [id]) if (off) out.add(x);
      else out.delete(x);
      if (!off && kindOf.get(id) === "new") for (const x of wayOf(ring, id)) out.delete(x);
      return { ...w, without: out };
    });

  const near = stop !== null || area !== null;
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      const on = e.target instanceof Element ? e.target : null;
      if (e.defaultPrevented || on?.closest("input, textarea, [contenteditable], dialog") || !(on === document.body || root.current?.contains(on))) return;
      const forth = e.key === (rtl ? "ArrowLeft" : "ArrowRight");
      if (e.key === "Escape" && near) back();
      else if (stop !== null && forth) next();
      else if (stop !== null && e.key === (rtl ? "ArrowRight" : "ArrowLeft")) to(stop && stops[stop - 1]!.kind === stops[stop]!.kind ? stop - 1 : null);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [near, rtl, stop, stops, next, to, back]);

  const aside = impact ? Math.round(Math.min(470, Math.max(320, room.w * 0.34))) : 0;
  const tip = (id: string) => {
    const place = ring.places.get(id);
    if (!place || (ring.areas.includes(id) && !place.text && !tied)) return null;
    const up = place.up ? ring.places.get(place.up) : undefined;
    const [kind, hit] = [kindOf.get(id), impact?.hits.find((h) => h.id === id)];
    return (
      <>
        {up && up.up !== null ? <small dir="auto">{up.name}</small> : null}
        <b dir="auto">{place.name}</b>
        {kind ? <em data-kind={kind}>{W.how[kind]}</em> : null}
        {hit?.why || place.text ? (
          <p dir="auto" data-why={hit ? "" : undefined}>
            {hit?.why || place.text}
          </p>
        ) : null}
        {kind || place.state === "kept" ? null : <em data-state={place.state}>{t(`lab.above.${place.state}`)}</em>}
        {tied ? (
          <em>
            {[tied.on.length ? W.rests(tied.on.length) : "", tied.under.length ? W.waits(tied.under.length) : ""].filter(Boolean).join(" · ")}
          </em>
        ) : null}
      </>
    );
  };
  return (
    <div ref={root} className="lm-above opus">
      <Ring ring={ring} hues={design.hues} at={at} over={over} onOver={setOver} marks={marks} light={light} ray={ray} only={only} hush={impact || lit.length ? 1 : tied ? 0.6 : 0} labels={labels} led={!impact && lit.length > 0 && labels[0]?.kind !== "area"} named={named} within={here ? null : area} look={look} insets={insets} aside={aside} onPress={press} onBeside={back} onHome={back} tip={tip} hands={hands}>
        {(view) => (
          <>
            {impact ? (
              <Side
                key={impact.id}
                view={view}
                ring={ring}
                impact={impact}
                insets={insets}
                wide={aside}
                here={here}
                place={here ? { nth: stops.filter((s, i) => s.kind === here.kind && i <= stop!).length, n: stops.filter((s) => s.kind === here.kind).length } : null}
                counts={countsOf(impact)}
                rest={rest}
                without={without}
                onNext={next}
                onAll={all}
                onKind={(k) => to(stops.findIndex((s) => s.kind === k))}
                onSolo={setSolo}
                onToggle={toggle}
                onAbout={(id) => onAbout([id])}
                onGo={onGo}
                onAnswer={onAnswer}
                onTake={() => onTake([...without])}
                onLeave={onLeave}
              />
            ) : null}
            {!impact && !isAll(view.goal) ? (
              <button type="button" className="lm-above-all" style={{ insetBlockStart: insets.top + 12 }} onClick={all}>
                {W.all}
              </button>
            ) : null}
          </>
        )}
      </Ring>
    </div>
  );
}

const signOf = (l: Lit): "clash" | "you" | "soft" | "cool" => (l.tone === "bad" ? "clash" : (l.tone ?? "you"));

/** Beside its like a part says whose it is: "One thing" alone is nobody's. */
function fullName(ring: Laid, id: string): string {
  const place = ring.places.get(id)!;
  const up = place.up ? ring.places.get(place.up) : undefined;
  const twins = (n: string) => up?.up != null && (ring.kids.get(up.up) ?? []).some((k) => k !== up.id && (ring.kids.get(k) ?? []).some((x) => ring.places.get(x)!.name === n));
  return up && twins(place.name) ? t("lab.above.of", { whose: up.name, name: place.name }) : place.name;
}
