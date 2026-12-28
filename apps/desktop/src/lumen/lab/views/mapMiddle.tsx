// What stands in the ring: the design by its name and what waits in it, or the one thing the person looks at, read in
// full with what can be done about it. The map around it stays where it is.

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { sentences } from "./before";
import { DO, SAY, TIES } from "./map.words";
import type { Heart, Piece } from "./mapHeart";
import { Sign, type Mark } from "./mapWord";

/** What waits, and can be gone through one after the other. */
export type Kind = "clash" | "again" | "draft" | "idea" | "alone";
/** What lights up while its number is pointed at: that, or what has just come. */
export type Lights = Kind | "came";
export const KINDS: readonly Kind[] = ["clash", "again", "draft", "idea", "alone"];

export interface Act {
  words: string;
  /** The key that does the same. */
  key?: string;
  /** The one most likely taken. */
  first?: boolean;
  /** Goes on to the next one: it has the same corner to itself on every plate of a walk, and nothing else ever stands there. */
  next?: boolean;
  do: () => void;
}

/** Something in the ring that can be pressed: what waits, or what can be done with an area. */
export interface Chip extends Piece {
  /** All of its kind are shown while it is pointed at. */
  kind?: Lights;
  mark?: Exclude<Mark, null>;
  /** Without it, it is only said. */
  do?: () => void;
}

interface RestProps {
  name: string;
  /** What has room of all this, and how large. */
  heart: Heart;
  hue: number | null;
  /** How much there is, or what she is on. */
  count: string | null;
  chips: readonly Chip[];
  /** Stands beside the count where that is said. */
  side?: Chip;
  /** The way back, when an area is in the middle: what it leads to. */
  over: string | null;
  onKind: (kind: Lights | null, e?: PointerEvent) => void;
  onBack: () => void;
  /** Shows the sentence the design began with. */
  onName?: () => void;
  /** Its name is being reworded. */
  pen: ReactNode;
  /** The design is only a sentence yet. */
  begins: boolean;
}

/** Nothing is looked at: what this is, how much it holds, and what waits. */
export function Rest({ name, heart, hue, count, chips, side, over, onKind, onBack, onName, pen, begins }: RestProps) {
  const of = new Map([...chips, ...(side ? [side] : [])].map((c) => [c.id, c]));
  const one = (c: Chip) => {
    const { id, kind } = c;
    const words = ((c === side ? heart.brief : heart.short) && c.short) || c.words;
    if (c.plain || !c.do)
      return (
        <span key={id} className={c.plain ? undefined : "lm-map-said"}>
          {c.mark ? <Sign mark={c.mark} /> : null}
          {words}
        </span>
      );
    return (
      <button key={id} type="button" className="lm-map-chip" data-kind={kind} aria-label={words === c.words ? undefined : c.words} onClick={c.do} onPointerEnter={(e) => kind && onKind(kind, e)} onPointerLeave={() => kind && onKind(null)} onFocus={(e) => kind && e.currentTarget.matches(":focus-visible") && onKind(kind)} onBlur={() => kind && onKind(null)}>
        {kind && kind !== "alone" && kind !== "came" ? <Sign mark={kind} /> : null}
        {words}
      </button>
    );
  };
  return (
    <div className="lm-map-rest" data-begins={begins ? "" : undefined} data-hue={hue === null ? undefined : ""} style={{ ...(hue === null ? {} : { "--lm-hue": hue }), "--lm-fs-map": `${heart.size}px` } as CSSProperties}>
      {over !== null ? (
        <button type="button" className="lm-map-back" onClick={onBack} aria-label={DO.back}>
          <i aria-hidden="true" />
          <span dir="auto">{over}</span>
        </button>
      ) : null}
      {pen ?? (
        <h2 dir="auto" style={{ inlineSize: `${heart.width}px` }}>
          {onName ? (
            <button type="button" onClick={onName} aria-label={`${name}: ${SAY.began}`}>
              {name}
            </button>
          ) : (
            name
          )}
        </h2>
      )}
      {count && heart.count ? (
        <div className="lm-map-chips lm-map-sum">
          <p>{count}</p>
          {heart.side && side ? one(side) : null}
        </div>
      ) : null}
      {heart.rows.map((row) => (
        <div key={row[0]} className="lm-map-chips">
          {row.map((id) => (of.has(id) ? one(of.get(id)!) : null))}
        </div>
      ))}
    </div>
  );
}

export interface PlateProps {
  hue: number | null;
  /** Said before the name, one after the other: its area, what it is, which of how many. */
  over: readonly string[];
  name: string;
  /** It goes, or is gone. */
  struck?: boolean;
  /** Why it waits, or what would happen; and the others behind it, on their list. */
  why?: string | null;
  others?: { words: string; do: () => void } | null;
  /** What it rests on, as it was and as it is; nothing now for what is out. */
  reads?: { was: string; now: string } | null;
  tone?: "warn" | "bad" | null;
  text?: string | null;
  /** Where one is chosen by its name, in place of its text. */
  find?: ReactNode;
  /** Why it is tied to what is pointed at, read in place of its text. */
  tie?: TieRead | null;
  /** Where its words stand beside its name already: what it is tied to and why, instead of the same words again. */
  links?: readonly TieRead[];
  ties?: { on: number; by: number; far: number; onOne?: string; byOne?: string } | null;
  /** Goes through what it rests on, or what rests on it. */
  onTies?: (how: "on" | "by") => void;
  acts: readonly Act[];
  onClose: () => void;
  /** One of several looked at one after the other: it stays as large, so that its buttons stay where they are. */
  steady?: boolean;
  /** `most`: how high it may get for what has to be read whole. */
  room: { w: number; h: number; most: number };
}
interface TieRead {
  how: "on" | "by" | "clash";
  name: string;
  why: string;
  nth?: string;
}

/** Px of a plate that stays as it is from one thing to the next: most texts have room in it. */
const STEADY = 292;
/** Px of a plate over its first line and under its last one. */
const RIMS = 21;

/** One thing, read in full. */
export function Plate({ hue, over, name, struck, why, others, reads, tone, text, find, tie, links, ties, onTies, acts, onClose, steady, room }: PlateProps) {
  const self = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // its text is read in whole sentences: as many as have room, and the first one always
  const parts = useMemo(() => sentences(text ?? ""), [text]);
  const key = [name, text, room.w, room.h, reads?.was, tie?.name, acts.length].join("|");
  const [less, setLess] = useState({ of: key, n: parts.length });
  const n = less.of === key ? less.n : parts.length;
  const [cut, setCut] = useState(false);
  const [more, setMore] = useState(0);
  const tall = steady ? Math.min(room.h, STEADY) : room.h;
  useLayoutEffect(() => {
    const [box, el] = [self.current, body.current];
    const [top, end] = [box?.firstElementChild, box?.lastElementChild] as (HTMLElement | null | undefined)[];
    if (!box || !top || !end) return;
    // What is pressed is never outside it, and what has to be read whole is: where the names around it leave less room
    // than that, it takes more.
    const set = (h: number) => {
      box.style.maxBlockSize = `${h}px`;
      if (steady) box.style.blockSize = `${h}px`;
    };
    set(tall);
    const short = end.offsetTop + end.offsetHeight - top.offsetTop + RIMS - box.clientHeight;
    const beyond = el ? el.scrollHeight - el.clientHeight : 0;
    if (beyond > 2 && !tie && n > 1) return setLess({ of: key, n: n - 1 });
    const add = Math.min(Math.ceil((short > 1 ? short : 0) + (beyond > 2 ? beyond : 0)), Math.max(0, room.most - tall));
    set(tall + add);
    setMore(add);
    if (!el) return;
    el.scrollTop = 0;
    setCut(el.scrollHeight > el.clientHeight + 2);
  }, [key, n, tie, why, reads, links, room.most, tall, steady, ties?.on, ties?.by]);
  return (
    <section ref={self} className="lm-map-plate" role="group" tabIndex={-1} aria-label={name} data-hue={hue === null ? undefined : ""} data-tone={tone ?? undefined} data-steady={steady ? "" : undefined} style={{ ...(hue === null ? {} : { "--lm-hue": hue }), "--lm-map-foot": `${-Math.round(tall / 2)}px`, inlineSize: `${room.w}px`, maxBlockSize: `${tall + more}px`, ...(steady ? { blockSize: `${tall + more}px` } : {}) } as CSSProperties}>
      <p className="lm-map-plate__over">
        {over.map((words) => (
          <span key={words} dir="auto">
            {words}
          </span>
        ))}
        <button type="button" className="lm-map-plate__close" onClick={onClose} aria-label={DO.close}>
          <span aria-hidden="true">×</span>
        </button>
      </p>
      <h3 dir="auto" data-struck={struck ? "" : undefined}>
        {name}
      </h3>
      {why ? (
        <p className="lm-map-plate__why">
          {why}
          {others ? (
            <>
              {" "}
              <button type="button" onClick={others.do}>
                {others.words}
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {find ? (
        find
      ) : tie || text || reads || links?.length ? (
        <div ref={body} className="lm-map-plate__text" data-cut={cut ? "" : undefined} data-scroll="">
          {tie ? (
            <Tied {...tie} />
          ) : (
            <>
              {reads ? (
                <div className="lm-map-plate__reads">
                  <p dir="auto">
                    <b>{reads.now ? SAY.before : SAY.said}</b> {reads.was}
                  </p>
                  {reads.now ? (
                    <p dir="auto">
                      <b>{SAY.nowSays}</b> {reads.now}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {text ? (
                <p dir="auto">
                  {parts.slice(0, n).join(" ")}
                  {n < parts.length ? " …" : null}
                </p>
              ) : null}
              {links?.map((x) => (
                <Tied key={`${x.how}:${x.name}`} {...x} />
              ))}
            </>
          )}
        </div>
      ) : null}
      {ties ? (
        <p className="lm-map-plate__ties">
          {ties.on || ties.by ? (
            (["on", "by"] as const).map((how) => {
              const one = how === "on" ? ties.onOne : ties.byOne;
              const words = one ? (how === "on" ? TIES.onOne(one) : TIES.byOne(one)) : how === "on" ? TIES.on(ties.on) : TIES.by(ties.by, ties.far);
              return ties[how] && onTies ? (
                <button key={how} type="button" onClick={() => onTies(how)}>
                  <Sign mark={how} />
                  {words}
                </button>
              ) : (
                <span key={how}>{words}</span>
              );
            })
          ) : (
            <span>{TIES.none}</span>
          )}
        </p>
      ) : null}
      <div className="lm-map-plate__acts">
        {acts.map((a) => (
          <button key={a.words} type="button" data-first={a.first ? "" : undefined} data-next={a.next ? "" : undefined} onClick={a.do} title={a.key}>
            {a.words}
            {a.key ? <kbd aria-hidden="true">{a.key}</kbd> : null}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Why it is tied to another one. */
function Tied({ how, name, why, nth }: TieRead) {
  return (
    <div className="lm-map-plate__tie" data-how={how}>
      <p>
        <Sign mark={how} />
        {TIES.because[how]} <b dir="auto">{name}</b>
        {nth ? <span className="lm-map-plate__nth">{nth}</span> : null}
      </p>
      {why ? <p dir="auto">{why}</p> : null}
    </div>
  );
}
