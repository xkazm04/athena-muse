// What hangs under a name while it is read, as Home's card does: what it says, what else it rests on and what else rests on
// it, each a way there, and what the person can do with it. Or the field they write in.

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { LabAsk, LabOption } from "../../../lib/contract";
import { ConsultButton } from "../../consult/ConsultButton";
import type { Ground } from "../../consult/store";
import { PickedBy } from "../../consult/Voices";
import { isolated, t, type MessageKey } from "../../locale/t";
import type { Side } from "../views/before";
import { useSettled } from "./settled";

/** Px a note is wide at 100 %. */
export const NOTE = 350;

/** The words of a note: where they have no room they scroll, and what one can do stands still under them. */
function Rolls({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [rolls, setRolls] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    const look = () => setRolls(el.scrollHeight > el.clientHeight + 1);
    look();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [children]);
  // the wheel is the map's where nothing scrolls; where something does, the keyboard gets there too
  return (
    <div ref={ref} className="lm-mind-rolls" data-scroll={rolls ? "" : undefined} tabIndex={rolls ? 0 : undefined}>
      {children}
    </div>
  );
}

export interface Tied {
  id: string;
  name: string;
}
export interface Act {
  word: string;
  act?: () => void;
  /** Behind it is a list. */
  of?: readonly Act[];
  /** It waits for the person's word. */
  first?: boolean;
}
/** Why one is here, while one goes through what waits. */
export interface Stopped {
  head: string;
  /** How many wait after this one. */
  left: number;
  why: readonly string[];
  besides: readonly Side[];
}
const SIDE: Record<Side["is"], MessageKey> = { before: "lab.says.walk.before", now: "lab.says.walk.now", said: "lab.says.walk.said", fresh: "lab.says.walk.fresh" };
interface NoteProps {
  stop?: Stopped;
  name: string;
  text: string;
  /** How many decisions rest on it in the end, and how many of them right on it. */
  carries?: { all: number; near: number };
  on: readonly Tied[];
  by: readonly Tied[];
  acts: readonly Act[];
  onGo: (id: string) => void;
}
const tiedList = (word: string, of: readonly Tied[], go: (id: string) => void) =>
  of.length > 0 && (
    <>
      <h4>{word}</h4>
      <ul>
        {of.map((o) => (
          <li key={o.id}>
            <button type="button" dir="auto" onClick={() => go(o.id)}>
              {o.name}
            </button>
          </li>
        ))}
      </ul>
    </>
  );

export function Note({ name, text, carries, on, by, acts, onGo, stop }: NoteProps) {
  const [list, setList] = useState<Act | null>(null);
  // what slid under a hand that lay still takes no press of it
  const meant = useSettled(name);
  return (
    <div className="lm-mind-note" data-panel="" role="group" aria-label={stop ? [stop.head, name, ...stop.why].join(". ") : name} data-stop={stop ? "" : undefined}>
      <Rolls>
        {stop && (
          <div className="lm-mind-why">
            <b>{stop.head}</b>
            {stop.why.map((w) => (
              <p key={w} dir="auto">
                {w}
              </p>
            ))}
            {stop.besides.length > 0 && (
              <dl>
                {stop.besides.map((s) => (
                  <Fragment key={`${s.of}/${s.is}`}>
                    <dt>{t(SIDE[s.is])}</dt>
                    <dd dir="auto">
                      {s.words.map((w, i) => (
                        <Fragment key={i}>
                          {i ? " " : null}
                          {w.own ? <b>{w.words}</b> : w.words}
                        </Fragment>
                      ))}
                    </dd>
                  </Fragment>
                ))}
              </dl>
            )}
          </div>
        )}
        {text && <p dir="auto">{text}</p>}
        {carries && <p className="lm-mind-carries">{t(!carries.all ? "lab.mind.carries.none" : carries.all > carries.near ? "lab.mind.carries.far" : "lab.mind.carries.all", { n: carries.all, near: carries.near })}</p>}
        {tiedList(t("lab.mind.on"), on, onGo)}
        {tiedList(t("lab.mind.by"), by, onGo)}
      </Rolls>
      <div className="lm-mind-acts" role="group" aria-label={t("lab.map.acts", { name: isolated(name) })}>
        {(list?.of ?? acts).map((a, i) => (
          <button key={`${i}${a.word}`} type="button" data-first={a.first || undefined} aria-expanded={a.of ? a === list : undefined} onClick={(e) => (e.detail > 1 || !meant(e) ? undefined : a.of ? setList(a) : a.act?.())}>
            {a.word}
          </button>
        ))}
        {stop && !list && <small>{stop.left ? t("lab.says.walk.more", { n: stop.left }) : t("lab.says.walk.last")}</small>}
        {list && (
          <button type="button" aria-expanded="true" onClick={() => setList(null)}>
            {t("lab.map.close")}
          </button>
        )}
      </div>
    </div>
  );
}

export interface Typed {
  name: string;
  text: string;
}
interface PenProps {
  /** The words it begins with; null for a new thought. */
  was: Typed | null;
  /** What it is about, for one who hears it. */
  label: string;
  /** Something else was asked for while words nobody kept yet stand here. */
  asking: boolean;
  typed: { current: Typed };
  onKeep: () => void;
  onLeave: () => void;
  onDrop: () => void;
  onStay: () => void;
}
/** Enter keeps, Escape leaves; words nobody kept yet are never thrown away unasked. */
export function Pen({ was, label, asking, typed, onKeep, onLeave, onDrop, onStay }: PenProps) {
  const first = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = first.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const keys = (e: KeyboardEvent) => {
    // what is typed belongs to the field: no key of the map or of the window
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onLeave();
    } else if (e.key === "Enter" && !e.shiftKey && (e.target as Element).tagName === "TEXTAREA") {
      e.preventDefault();
      onKeep();
    }
  };
  const field = (part: keyof Typed, words: string, rows: number) => (
    <textarea ref={part === "name" ? first : undefined} dir="auto" rows={rows} data-part={part} aria-label={words} placeholder={words} defaultValue={typed.current[part]} onChange={(e) => (typed.current[part] = e.target.value)} />
  );
  return (
    <div className="lm-mind-note" data-panel="" role="group" aria-label={label} onKeyDown={keys}>
      <Rolls>
        {field("name", was ? t("lab.map.name") : t("lab.map.write"), was ? 2 : 3)}
        {was && field("text", t("lab.map.text"), 4)}
      </Rolls>
      <div className="lm-mind-acts" role={asking ? "alert" : undefined}>
        {asking && <span>{t("lab.map.lose")}</span>}
        <button type="button" data-first="" onClick={asking ? onDrop : onKeep}>
          {asking ? t("lab.map.drop") : t("lab.map.keep")}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!asking) return onLeave();
            onStay();
            first.current?.focus({ preventScroll: true });
          }}
        >
          {asking ? t("lab.map.stay") : t("lab.map.close")}
        </button>
      </div>
    </div>
  );
}

interface OptionsProps {
  ask: LabAsk;
  /** What others may be asked about it by. */
  about: string;
  ground: Ground;
  /** The answer on its way; nothing else is taken meanwhile. */
  picked: string | null;
  /** The one that is meant: what it would do is shown until another is, or the question is left. */
  meant: string | null;
  waits: boolean;
  onOver: (option: string | null) => void;
  onPick: (e: MouseEvent, option: LabOption) => void;
  onOwn: () => void;
  onLater: () => void;
}
/** Her question's answers, under the question. Why she asks stands in her panel: here one sees what each would do. */
export function Options({ ask, about, ground, picked, meant, waits, onOver, onPick, onOwn, onLater }: OptionsProps) {
  const left = useRef(onOver);
  left.current = onOver;
  useEffect(() => () => left.current(null), []);
  return (
    <div className="lm-mind-note" data-panel="" data-asks="" role="group" aria-label={ask.ask}>
      <Rolls>
        {ask.options.map((o) => (
          <button key={o.id} type="button" className="lm-mind-option" aria-pressed={picked === o.id || undefined} aria-disabled={waits || undefined} onClick={(e) => !waits && onPick(e, o)} data-meant={meant === o.id || undefined} onPointerEnter={() => onOver(o.id)} onFocus={() => onOver(o.id)}>
            <PickedBy option={o.id} />
            <b dir="auto">{o.label}</b>
            <span dir="auto">{o.says}</span>
            {ask.advise === o.id && (
              <em title={ask.because}>{t("lab.advice")}</em>
            )}
          </button>
        ))}
      </Rolls>
      <div className="lm-mind-acts">
        <button type="button" aria-disabled={waits || undefined} onClick={() => !waits && onOwn()}>
          {t("decision.say.open")}
        </button>
        <button type="button" aria-disabled={waits || undefined} onClick={() => !waits && onLater()}>
          {t("lab.later")}
        </button>
        <ConsultButton surface="lab" about={about} apart ground={ground} />
      </div>
    </div>
  );
}
