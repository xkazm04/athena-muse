// The middle of the page: what the design is and what one says to her; and when something new is on the table, what it is,
// what only the person can answer, and what becomes of it.

import { useState, type RefObject } from "react";
import type { AboveState, Impact, ImpactHow } from "../../design";
import { MarkOf, type Mark } from "./marks";
import { HOWS } from "./reach";
import type { Shape } from "./shape";
import { W } from "./words";

export interface BandProps {
  shape: Shape;
  root: number;
  way: readonly number[];
  onRoot: (i: number) => void;
  filter: AboveState | null;
  onFilter: (s: AboveState | null) => void;
  typed: string;
  onType: (t: string) => void;
  found: number | null;
  field: RefObject<HTMLInputElement>;
  about: readonly string[];
  /** The place whose inside is shown: what is said is about it. */
  inside: string | null;
  onAbout: () => void;
  onSend: () => void;
  onKey: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onClose: () => void;
  impact: Impact | null;
  answered: string | null;
  kind: Mark | null;
  onKind: (k: Mark | null) => void;
  without: number;
  onTake: () => void;
  onLeave: () => void;
}

export function Band(p: BandProps) {
  const { shape, impact } = p;
  const [live] = useState(() => `lm-ab-ask-${Math.random().toString(36).slice(2)}`);
  const has = shape.nodes[p.root]!.has;
  const hint = p.found === null ? null : W.found(p.found);
  // with places picked one speaks about these, and does not answer her
  const asks = !!impact?.ask && !p.answered && !p.about.length;
  const words = p.about.length ? W.fieldAbout : p.inside ? W.fieldIn(p.inside) : W.field;
  const field = (
    <form
      className="lm-ab-say"
      onSubmit={(e) => {
        e.preventDefault();
        p.onSend();
      }}
    >
      {p.about.length > 0 && (
        <button type="button" className="lm-ab-about" title={`${p.about.join(", ")}. ${W.clear}`} aria-label={`${W.aboutLead} ${W.about(p.about)}. ${W.clear}`} onClick={p.onAbout}>
          <span>{W.aboutLead}</span> <bdi>{W.about(p.about)}</bdi>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 3L9 9M9 3L3 9" />
          </svg>
        </button>
      )}
      <input ref={p.field} dir="auto" value={p.typed} placeholder={asks ? W.answer : words} aria-label={asks ? impact.ask : words} onChange={(e) => p.onType(e.target.value)} onKeyDown={p.onKey} />
      <button type="submit" aria-label={W.send} disabled={!p.typed.trim()}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 13V3.5M3.8 7.5L8 3.2L12.2 7.5" />
        </svg>
      </button>
    </form>
  );
  if (impact) {
    const counts = Object.fromEntries(HOWS.map((h) => [h, impact.hits.filter((x) => x.how === h).length])) as Record<ImpactHow, number>;
    return (
      <div className="lm-ab-band__in" data-impact="">
        <div className="lm-ab-new" dir="auto">
          <p className="lm-ab-said" title={impact.said}>{impact.said}</p>
          <p className="lm-ab-says">{impact.says}</p>
        </div>
        <div className="lm-ab-ask" id={live}>
          {impact.ask && !p.answered && <p dir="auto">{impact.ask}</p>}
          {p.answered && <p dir="auto" data-answered="">{W.youSaid(p.answered)}</p>}
          {field}
          {hint && <small>{hint}</small>}
        </div>
        <div className="lm-ab-take">
          <button type="button" data-first="" onClick={p.onTake}>
            {W.take(p.without)}
          </button>
          <button type="button" onClick={p.onLeave}>
            {W.leave}
          </button>
          {impact.ask && !p.answered && <small>{W.stays}</small>}
        </div>
        <div className="lm-ab-kinds" role="group">
          {HOWS.filter((h) => counts[h] > 0).map((h) => (
            <button key={h} type="button" data-kind={h} aria-pressed={p.kind === h} onClick={() => p.onKind(p.kind === h ? null : h)}>
              <MarkOf kind={h} />
              <span dir="auto">{W.how[h](counts[h])}</span>
            </button>
          ))}
          {impact.added.length > 0 && (
            <button type="button" data-kind="new" aria-pressed={p.kind === "new"} onClick={() => p.onKind(p.kind === "new" ? null : "new")}>
              <MarkOf kind="new" />
              <span dir="auto">{W.fresh(impact.added.length)}</span>
            </button>
          )}
          <button type="button" className="lm-ab-back" onClick={p.onClose}>
            {W.back}
          </button>
        </div>
        <p className="lm-ab-hear" aria-live="polite">
          {W.sum(counts, impact.added.length, shape.nodes.length)}
        </p>
      </div>
    );
  }
  return (
    <div className="lm-ab-band__in">
      <div className="lm-ab-what">
        <p className="lm-ab-name">
          {p.root !== 0 && (
            <>
              {[0, ...p.way].map((i) => (
                <button key={i} type="button" onClick={() => p.onRoot(i)}>
                  <bdi>{shape.nodes[i]!.place.name}</bdi>
                </button>
              ))}
            </>
          )}
          <b dir="auto">{shape.nodes[p.root]!.place.name}</b>
        </p>
        <p className="lm-ab-counts">
          <span dir="auto">{W.places(shape.nodes[p.root]!.size)}</span>
          {(["open", "empty", "draft"] as const).filter((s) => has[s] > 0).map((s) => (
            <button key={s} type="button" data-state={s} aria-pressed={p.filter === s} onClick={() => p.onFilter(p.filter === s ? null : s)}>
              <i />
              <span dir="auto">{W.state[s](has[s])}</span>
            </button>
          ))}
        </p>
      </div>
      <div className="lm-ab-ask">
        {field}
        {hint && <small aria-live="polite">{hint}</small>}
      </div>
      <button type="button" className="lm-ab-back" onClick={p.onClose}>
        {W.back}
      </button>
    </div>
  );
}
