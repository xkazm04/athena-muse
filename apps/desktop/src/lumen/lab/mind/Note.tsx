// What hangs under a name while it is read, as Home's card does: what it says, what else it rests on and what else rests on
// it, each a way there, and what the person can do with it. Or the field they write in.

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { Lab, LabAsk, LabOption, LabPoint } from "../../../lib/contract";
import { ConsultButton } from "../../consult/ConsultButton";
import type { Ground } from "../../consult/store";
import { PickedBy } from "../../consult/Voices";
import { isolated, t, type MessageKey } from "../../locale/t";
import { Facts } from "../Account";
import { factsAt } from "../beside";
import type { Piece, Side } from "../views/before";
import { useSettled } from "./settled";
import { NO_WHY } from "../views/hand";
import { Words, tooLong } from "../views/Words";

/** Px a note is wide at 100 %. */
export const NOTE = 350;

/** The words of a note: where they have no room they scroll, and what one can do stands still under them. */
export function Rolls({ children }: { children: ReactNode }) {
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

/** Words, with those only this side has marked. */
export const Pieces = ({ of }: { of: readonly Piece[] }) =>
  of.map((w, i) => (
    <Fragment key={i}>
      {i ? " " : null}
      {w.own ? <b>{w.words}</b> : w.words}
    </Fragment>
  ));

export interface Tied {
  id: string;
  name: string;
  /** Why the one rests on the other. */
  why?: string;
}
/** So many are listed before the rest is asked for. */
const LISTED = 4;
export interface Act {
  word: string;
  act?: () => void;
  /** Behind it is a list. */
  of?: readonly Act[];
  /** It waits for the person's word. */
  first?: boolean;
  /** The key that does the same on the map: one meets it in the button's hint. */
  key?: string;
}
export const hinted = (word: string, key: string | undefined) => (key ? { title: `${word} (${isolated(key)})`, "aria-keyshortcuts": key } : {});
/** Why one is here, while one goes through what waits. */
export interface Stopped {
  head: string;
  /** How many wait after this one; undefined when one is not going through them. */
  left?: number;
  why: readonly string[];
  besides: readonly { of: string; is: Side["is"] | "still" | "then"; words: readonly Piece[] }[];
}
const SIDE: Record<Stopped["besides"][number]["is"], MessageKey> = { still: "lab.says.walk.now", then: "lab.turn.offered", before: "lab.says.walk.before", now: "lab.says.walk.now", said: "lab.says.walk.said", fresh: "lab.says.walk.fresh" };
interface NoteProps {
  stop?: Stopped;
  name: string;
  text: string;
  /** The point it is, with what it knows. */
  point?: LabPoint;
  lab: Lab;
  /** How many decisions rest on it in the end, and how many of them right on it. */
  carries?: { all: number; near: number };
  on: readonly Tied[];
  by: readonly Tied[];
  /** What it does not fit. */
  against?: readonly Tied[];
  /** Tied to it one way or the other, and on another part of the map. */
  away?: readonly Tied[];
  acts: readonly Act[];
  onGo: (id: string) => void;
}
/** Each a way there, with its reason under it. */
function TiedList({ word, of, go, warns }: { word: string; of: readonly Tied[]; go: (id: string) => void; warns?: boolean }) {
  const [all, setAll] = useState(false);
  if (!of.length) return null;
  // one more than that is listed as well: a word for it is no shorter
  const shown = all || of.length <= LISTED + 1 ? of : of.slice(0, LISTED);
  return (
    <>
      <h4 data-warns={warns || undefined}>{word}</h4>
      <ul>
        {shown.map((o) => (
          <li key={o.id}>
            <button type="button" dir="auto" onClick={() => go(o.id)}>
              {o.name}
            </button>
            {o.why && o.why !== NO_WHY && <p dir="auto">{o.why}</p>}
          </li>
        ))}
        {shown.length < of.length && (
          <li>
            <button type="button" data-more="" onClick={() => setAll(true)}>
              {t("lab.mind.more", { n: of.length - shown.length })}
            </button>
          </li>
        )}
      </ul>
    </>
  );
}

/** What the tool its thing is built with says here. */
function There({ lab, id }: { lab: Lab; id: string }) {
  const facts = factsAt(lab, id);
  if (!facts.length) return null;
  return (
    <>
      <h4>{t("lab.beside.with", { tool: lab.beside!.tool })}</h4>
      <ul>
        {facts.map((f) => (
          <li key={f.key}>
            <b dir="auto">{f.name}</b> <small>{t(f.fails?.length ? "lab.beside.fails" : `lab.beside.is.${f.state}`)}</small>
            {f.says ? <p dir="auto">{f.says}</p> : f.stands === "same" ? null : <p>{t(f.stands === "ours" ? "lab.beside.ours" : f.stands === "theirs" ? "lab.beside.theirs" : "lab.beside.both", { tool: lab.beside!.tool })}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

export function Note({ name, text, point, lab, carries, on, by, against = [], away = [], acts, onGo, stop }: NoteProps) {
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
                      <Pieces of={s.words} />
                    </dd>
                  </Fragment>
                ))}
              </dl>
            )}
          </div>
        )}
        <TiedList word={t("lab.mind.against")} of={against} go={onGo} warns />
        {text && <p dir="auto">{text}</p>}
        {point && <Facts lab={lab} point={point} />}
        {point?.fact && <p className="lm-mind-carries">{t("lab.fact.is")}</p>}
        {point && <There lab={lab} id={point.id} />}
        {carries && <p className="lm-mind-carries">{t(!carries.all ? "lab.mind.carries.none" : carries.all > carries.near ? "lab.mind.carries.far" : "lab.mind.carries.all", { n: carries.all, near: carries.near })}</p>}
        <TiedList word={t("lab.mind.on")} of={on} go={onGo} />
        <TiedList word={t("lab.mind.by")} of={by} go={onGo} />
        <TiedList word={t("lab.inside.elsewhere")} of={away} go={onGo} />
      </Rolls>
      <div className="lm-mind-acts" role="group" aria-label={t("lab.map.acts", { name: isolated(name) })}>
        {(list?.of ?? acts).map((a, i) => (
          <button key={`${i}${a.word}`} type="button" data-first={a.first || undefined} aria-expanded={a.of ? a === list : undefined} {...hinted(a.word, a.key)} onClick={(e) => (e.detail > 1 || !meant(e) ? undefined : a.of ? setList(a) : a.act?.())}>
            {a.word}
          </button>
        ))}
        {stop?.left !== undefined && !list && <small>{stop.left ? t("lab.says.walk.more", { n: stop.left }) : t("lab.says.walk.last")}</small>}
        {list && (
          <button type="button" aria-expanded="true" onClick={() => setList(null)}>
            {t("lab.map.close")}
          </button>
        )}
      </div>
    </div>
  );
}

interface PenProps {
  /** It has words already, which are changed here: all of them, as one text. */
  old: boolean;
  /** What it is about, for one who hears it. */
  label: string;
  /** A name and what else it says: each has a field of its own. */
  apart: boolean;
  typed: { current: string };
  /** Why the last words were not taken. */
  refused: string;
  /** New each time the field is emptied, or words come back into it. */
  nib?: number;
  /** Keeps what stands there; without `old` the field goes on: beside it, under it, or one level out. With nothing written:
   *  whether the key was of use. */
  onKeep: (then: Then) => boolean;
  onLeave: () => void;
}
export type Then = "beside" | "under" | "out";
/** Enter keeps, Escape leaves; words nobody kept yet stand there again when it is opened again. */
export function Pen({ old, label, apart, typed, refused, nib = 0, onKeep, onLeave }: PenProps) {
  const keep = (then: Then = "beside") => tooLong(typed.current) > 0 || onKeep(then);
  const keys = (e: KeyboardEvent) => {
    // what is typed belongs to the field: no key of the map or of the window
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onLeave();
    } else if (e.key === "Enter" && !e.shiftKey && (e.target as Element).tagName === "TEXTAREA") {
      e.preventDefault();
      keep();
    } else if (!old && (e.target as Element).tagName === "TEXTAREA") {
      // with nothing written the arrows go on from the last thought, and Tab is the page's where there is nothing to go under
      const none = !typed.current.trim();
      if (e.key === "Tab" ? keep(e.shiftKey ? "out" : "under") : none && e.key.startsWith("Arrow") && keep()) e.preventDefault();
    }
  };
  const words = t(old ? "lab.map.words" : "lab.map.write");
  return (
    <div className="lm-mind-note" data-panel="" role="group" aria-label={label} onKeyDown={keys}>
      <Rolls>
        <Words key={nib} start={typed.current} apart={apart} label={apart ? t("lab.write.name") : words} refused={refused} onType={(all) => (typed.current = all)} />
        <small>{t(apart ? "lab.write.apart" : old ? "lab.map.first" : "lab.write.next")}</small>
      </Rolls>
      <div className="lm-mind-acts">
        <button type="button" data-first="" onClick={() => keep()}>
          {t("lab.map.keep")}
        </button>
        <button type="button" onClick={onLeave}>
          {t(old ? "lab.map.close" : "lab.write.end")}
        </button>
      </div>
    </div>
  );
}

interface PickerProps {
  name: string;
  /** What it rests on, or the area it belongs in. */
  what: "tie" | "into";
  /** What fits the words typed, and of that what is tied to it already. */
  find: (typed: string) => { fits: readonly Tied[]; tied: readonly Tied[] };
  onPick: (id: string) => void;
  onLeave: () => void;
}
const PICKS = {
  tie: { of: "lab.mind.tie.of", how: "lab.mind.tie.how", field: "lab.mind.tie.field" },
  into: { of: "lab.mind.into.of", how: "lab.mind.into.how", field: "lab.mind.into.field" },
} as const satisfies Record<string, Record<string, MessageKey>>;
/** What it rests on, or its area, is chosen: on the map, or here by typing its name. */
export function Picker({ name, what, find, onPick, onLeave }: PickerProps) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const list = useId();
  const says = PICKS[what];
  // the list came under a hand that lay still
  const meant = useSettled(name);
  const { fits, tied } = find(typed);
  const now = Math.min(at, fits.length - 1);
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === "Escape") onLeave();
    else if (by && fits.length) setAt((now + by + fits.length) % fits.length);
    else if (e.key === "Enter" && (e.target as Element).tagName === "INPUT") {
      if (fits[now]) onPick(fits[now].id);
    } else return;
    e.preventDefault();
  };
  return (
    <div className="lm-mind-note" data-panel="" role="group" aria-label={t(says.of, { name: isolated(name) })} onKeyDown={keys}>
      <Rolls>
        <p>{t(says.how)}</p>
        <input
          type="text"
          dir="auto"
          data-caret=""
          role="combobox"
          aria-expanded={fits.length > 0}
          aria-controls={list}
          aria-activedescendant={fits[now] ? `${list}-${now}` : undefined}
          aria-label={t(says.field)}
          placeholder={t(says.field)}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setAt(0);
          }}
        />
        <ul id={list} role="listbox" aria-label={t(says.of, { name: isolated(name) })}>
          {fits.map((o, i) => (
            <li key={o.id} id={`${list}-${i}`} role="option" aria-selected={i === now}>
              <button type="button" tabIndex={-1} dir="auto" onClick={(e) => meant(e) && onPick(o.id)}>
                {o.name}
              </button>
            </li>
          ))}
        </ul>
        {typed.trim() && !fits.length && <p role="status">{tied.length ? t("lab.mind.tie.already", { name: isolated(tied[0]!.name) }) : t("lab.map.hits.none")}</p>}
      </Rolls>
      <div className="lm-mind-acts">
        <button type="button" onClick={onLeave}>
          {t("lab.map.close")}
        </button>
      </div>
    </div>
  );
}

/** One was let go on another: whether it rests on it is asked there. Without `onYes` the two are tied already. */
export function RestsOn({ name, onYes, onNo }: { name: string; onYes?: () => void; onNo: () => void }) {
  const words = t(onYes ? "lab.mind.tie.drop" : "lab.mind.tie.already", { name: isolated(name) });
  const caret = { "data-caret": "" };
  return (
    <div className="lm-mind-note" data-panel="" data-stop="" role="alertdialog" aria-label={words}>
      <Rolls>
        <p>{words}</p>
      </Rolls>
      <div className="lm-mind-acts">
        {onYes && (
          <button type="button" data-first="" {...caret} onClick={onYes}>
            {t("lab.mind.tie.yes")}
          </button>
        )}
        <button type="button" {...(onYes ? {} : caret)} onClick={onNo}>
          {t(onYes ? "lab.mind.tie.no" : "lab.map.close")}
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
  onOver: (option: string | null, focused?: boolean) => void;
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
          <button key={o.id} type="button" className="lm-mind-option" aria-pressed={picked === o.id || undefined} aria-disabled={waits || undefined} onClick={(e) => !waits && onPick(e, o)} data-meant={meant === o.id || undefined} onPointerEnter={() => onOver(o.id)} onPointerMove={() => onOver(o.id)} onFocus={() => onOver(o.id, true)}>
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
