// What is said beside the tree while something new is on the table: her one sentence, or the reason of the place that has turned to
// the eye, with the light going on from the place into the words. What the hand presses stands still, whatever turns.

import { useLayoutEffect, useRef, useState } from "react";
import type { Impact } from "../../design";
import type { Insets } from "../../../../canvas/types";
import type { Ring } from "../../round";
import { footOf, isAll, LOW, spotAt, stacked } from "./eye";
import type { View } from "./Ring";
import { firstOf, KINDS, type Kind, type Stop } from "./stops";
import { W } from "./words";

export interface SideProps {
  view: View;
  ring: Ring;
  impact: Impact;
  insets: Insets;
  wide: number;
  here: Stop | null;
  place: { nth: number; n: number } | null;
  counts: Record<Kind, number>;
  /** What was not gone through yet. */
  rest: Kind | null;
  without: ReadonlySet<string>;
  onNext: () => void;
  onAll: () => void;
  onKind: (k: Kind) => void;
  onSolo: (k: Kind | null) => void;
  onToggle: (id: string) => void;
  onAbout: (id: string) => void;
  onGo: (id: string) => void;
  onAnswer: () => void;
  onTake: () => void;
  onLeave: () => void;
}

export function Side({ view, ring, impact, insets, wide, here, place, counts, rest, without, onNext, onAll, onKind, onSolo, onToggle, onAbout, onGo, onAnswer, onTake, onLeave }: SideProps) {
  const words = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  // where the words of each place stand: level with it, once they are measured
  const [at, setAt] = useState<{ of: Stop | null; tops: readonly number[]; lines: readonly number[] }>({ of: null, tops: [], lines: [] });
  const { goal, frame, size, reading } = view;
  useLayoutEffect(() => {
    if (!here || !words.current || !foot.current) return;
    const rows = [...words.current.children] as HTMLElement[];
    const first = rows.map((el) => {
      const name = el.querySelector<HTMLElement>("h3")!;
      return name.offsetTop + parseFloat(getComputedStyle(name).lineHeight) / 2;
    });
    const ideal = here.ids.map((id, i) => spotAt(ring.seats.get(id)!, ring.deep, frame, goal).y - first[i]!);
    const tops = stacked(ideal, rows.map((el) => el.offsetHeight), insets.top + 16, foot.current.offsetTop - 14, 20);
    setAt({ of: here, tops, lines: tops.map((y, i) => y + first[i]!) });
  }, [here, ring, frame, goal, size, insets, wide]);
  const n = without.size;
  const last = !!place && place.nth >= place.n;
  const order = here ? here.ids : [];
  const edge = reading.left ? wide + 10 : size.w - wide - 10;
  return (
    <>
      {here && at.of === here ? (
        <svg key={here.ids.join()} className="lm-above-into" aria-hidden="true">
          {order.map((id, i) => {
            const p = view.spot(id);
            if (!p) return null;
            const half = (p.x + edge) / 2;
            return <path key={id} data-kind={here.kind} data-out={without.has(id) ? "" : undefined} d={`M${p.x} ${p.y}C${half} ${p.y} ${half} ${at.lines[i]} ${edge} ${at.lines[i]}`} />;
          })}
        </svg>
      ) : null}
      <div className="lm-above-side" style={{ inlineSize: wide }}>
        {here ? (
          <div ref={words} key={here.ids.join()} className="lm-above-why" data-one={here.ids.length === 1 ? "" : undefined} aria-live="polite">
            {here.ids.map((id, i) => {
              const spot = ring.places.get(id)!;
              const hit = impact.hits.find((h) => h.id === id);
              const off = without.has(id);
              const up = here.kind === "new" ? spot.up : ring.areaOf.get(id);
              // a few of one area are read beside its name on the tree
              const whose = up && (here.kind === "new" || here.ids.length === 1) && up !== id && !here.ids.includes(up) ? ring.places.get(up)?.name : undefined;
              return (
                <section key={id} data-kind={here.kind} data-out={off ? "" : undefined} style={{ top: at.of === here ? at.tops[i] : 0, visibility: at.of === here ? undefined : "hidden" }}>
                  <h3>
                    <button type="button" dir="auto" title={hit ? W.go : undefined} disabled={!hit} onClick={() => onGo(id)}>
                      {spot.name}
                    </button>
                    {whose ? <small dir="auto">{whose}</small> : null}
                  </h3>
                  <p dir="auto">{hit?.why ?? spot.text}</p>
                  <div>
                    <button type="button" aria-pressed={off} onClick={() => onToggle(id)}>
                      {off ? W.undo : hit ? W.keep : W.out}
                    </button>
                    {off ? <span>{hit ? W.kept : W.gone}</span> : null}
                    {hit && !off ? (
                      <button type="button" onClick={() => onAbout(id)}>
                        {W.about}
                      </button>
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="lm-above-first" style={{ insetBlockEnd: size.h - (foot.current?.offsetTop ?? size.h - 200) + 22 }} aria-live="polite">
            <p dir="auto">{rest === "clash" || !counts.clash ? firstOf(impact.says) : impact.says}</p>
            {impact.ask ? (
              <button type="button" dir="auto" onClick={onAnswer}>
                {impact.ask}
              </button>
            ) : null}
          </div>
        )}
        <div ref={foot} className="lm-above-foot" data-low={size.h < LOW ? "" : undefined} style={{ insetBlockEnd: insets.bottom + footOf(size.h, view.letters).lift }}>
          <div>
            <button type="button" className="lm-above-next" onClick={onNext}>
              {here ? (last ? W.all : W.next) : W.begin[rest ?? KINDS.find((k) => counts[k])!]}
            </button>
            {place ? <bdi>{W.of(place.nth, place.n)}</bdi> : null}
            {!last && !isAll(goal) ? (
              <button type="button" onClick={onAll}>
                {W.all}
              </button>
            ) : null}
          </div>
          <div data-end={here || rest === "clash" ? undefined : ""}>
            <button type="button" onClick={onTake}>
              {n ? W.takeWithout(n) : W.take}
            </button>
            <button type="button" onClick={onLeave}>
              {W.leave}
            </button>
          </div>
          <div className="lm-above-kinds" role="group" aria-label={W.kinds}>
            {KINDS.filter((k) => counts[k]).map((k) => (
              <button key={k} type="button" data-kind={k} aria-pressed={here?.kind === k} onPointerEnter={() => onSolo(k)} onPointerLeave={() => onSolo(null)} onClick={() => onKind(k)}>
                <i />
                <bdi>
                  {counts[k]} {W.kind[k]}
                </bdi>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
