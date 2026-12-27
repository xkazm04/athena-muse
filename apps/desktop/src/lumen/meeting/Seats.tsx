// The row in which the person chooses her form (ADR 0109): all of them at once, hanging from the line, and
// each of them alive. She sleeps in her seat until a hand comes near. The one who is on the stage has left her
// seat: what stays there is the mark, an oval with a line through it, and the line carries the words that keep
// her. It is a radio group: one tab stop, the arrows, Home and End go from one to the next, and a click, Enter
// or Space calls her onto the stage. Where there is a stage, an arrow calls the next one at once, and the
// keyboard goes with whoever is there or on her way. What moves is in seats/hung.ts.

import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Hanging, HungRow, type RowAt } from "./seats/hung";
import "./seats/seats.css";
import type { AthenaForm, Light } from "./types";

export interface SeatsProps {
  /** The order and the words come from outside. */
  forms: readonly { id: AthenaForm; name: string }[];
  light: Light;
  /** She stands on the stage, kept or as a trial: her seat is empty. */
  chosen: AthenaForm | null;
  /** She is on her way to the stage, and awake in her seat until she gets there. */
  tried: AthenaForm | null;
  calm: boolean;
  /** The name of the group for a screen reader. */
  label: string;
  /** What the empty seat says: a touch on it keeps her. Without it there is only the mark. */
  use?: string;
  /** Meant from elsewhere: by a word that is still being said, or by arrow keys outside the row. */
  near?: AthenaForm | null;
  /** Nobody is there before it is `down`, and with `gone` they all go up into the line. */
  at?: RowAt;
  /** The hand or the keyboard is on it, and stays for a moment: the stage fetches her files. */
  onNear(form: AthenaForm | null): void;
  /** Click, Enter or Space. */
  onTry(form: AthenaForm): void;
  /** An arrow key calls the next one, or the one before. Without it the arrows only go from seat to seat. */
  onStep?(by: 1 | -1): void;
  /** Where each seat hangs: the line above bends over it by `sagOf(near)` (seats/seat.ts). `x` is the middle,
   *  in pixels of the page. Who is not there yet is left out, and nobody hangs when the row is gone. */
  onHang(seats: readonly Hanging[]): void;
}

/** A hand that only passes over a seat does not ask for her files. */
const STAYS_MS = 110;

/** Where an arrow key leads; null for every other key. */
function stepOf(key: string, mirrored: boolean): 1 | -1 | null {
  if (key === "ArrowDown" || key === (mirrored ? "ArrowLeft" : "ArrowRight")) return 1;
  if (key === "ArrowUp" || key === (mirrored ? "ArrowRight" : "ArrowLeft")) return -1;
  return null;
}

export function Seats(props: SeatsProps) {
  const { forms, light, chosen, tried, calm, label, use, near: meant = null, at = "down", onNear, onTry, onStep, onHang } = props;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const seats = useRef(new Map<AthenaForm, HTMLButtonElement>());
  const row = useRef<HungRow | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  /** The seat under the hand, the one the keyboard is on, and the one that was on last. */
  const [hand, setHand] = useState<AthenaForm | null>(null);
  const [key, setKey] = useState<AthenaForm | null>(null);
  const [last, setLast] = useState<AthenaForm | null>(null);
  /** Her film cannot be had in this light: her seat stays empty. */
  const [missing, setMissing] = useState<ReadonlySet<AthenaForm>>(new Set());

  const ids = useMemo(() => forms.map((f) => f.id), [forms]);
  const here = (form: AthenaForm | null) => (form !== null && ids.includes(form) ? form : null);
  const felt = here(hand) ?? here(key);
  const near = here(meant) ?? felt;
  const away = here(chosen);
  const called = tried === chosen ? null : here(tried);
  const stop = here(last) ?? away ?? ids[0];

  // what is told goes to whoever listens now, without hanging up a new row
  const tell = useRef({ onNear, onHang });
  useLayoutEffect(() => {
    tell.current = { onNear, onHang };
  });

  useLayoutEffect(() => {
    const made = new HungRow(root.current!, canvas.current!, (form) => seats.current.get(form) ?? null, {
      hang: (all) => tell.current.onHang(all),
      here: (form, has) =>
        setMissing((was) => {
          if (was.has(form) !== has) return was;
          return new Set(has ? [...was].filter((f) => f !== form) : [...was, form]);
        }),
    });
    row.current = made;
    return () => made.dispose();
  }, []);

  useLayoutEffect(() => {
    const place = (form: AthenaForm | null) => (form ? ids.indexOf(form) : -1);
    row.current?.set({ forms: ids, light, at, near: at === "down" ? place(near) : -1, away: place(away), called: place(called), calm });
  }, [ids, light, at, near, away, called, calm]);

  const told = useRef<AthenaForm | null>(null);
  useEffect(() => {
    if (felt === told.current) return;
    const say = () => {
      told.current = felt;
      tell.current.onNear(felt);
    };
    if (!felt) return say();
    const stays = setTimeout(say, STAYS_MS);
    return () => clearTimeout(stays);
  }, [felt]);

  /** Whom the keyboard goes with: the one who is meant, on her way, or there. */
  const with_ = here(meant) ?? called ?? away;
  useLayoutEffect(() => {
    const at = document.activeElement;
    const to = with_ ? seats.current.get(with_) : undefined;
    if (to && at !== to && root.current?.contains(at)) to.focus({ preventScroll: true });
  }, [with_]);

  /** Seats also move under a hand that stands still. Only a hand that moves means another one. */
  const onPointerMove = ({ clientX: x, clientY: y, target }: PointerEvent) => {
    if (x === pointer.current.x && y === pointer.current.y) return;
    pointer.current = { x, y };
    const seat = (target as Element).closest<HTMLElement>("[data-card]");
    setHand((seat?.dataset.card as AthenaForm | undefined) ?? null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const from = ids.findIndex((id) => seats.current.get(id) === e.target);
    if (from < 0) return;
    const end = e.key === "Home" ? 0 : e.key === "End" ? ids.length - 1 : null;
    const by = stepOf(e.key, getComputedStyle(e.currentTarget.parentElement ?? e.currentTarget).direction === "rtl");
    if (end === null && by === null) return;
    e.preventDefault();
    e.stopPropagation();
    setHand(null);
    if (by !== null && onStep) return onStep(by);
    seats.current.get(ids[end ?? (from + by! + ids.length) % ids.length]!)?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={root}
      className="lm-seats"
      role="radiogroup"
      aria-label={label}
      data-at={at}
      data-light={light}
      onKeyDown={onKeyDown}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setHand(null)}
      onBlur={(e) => {
        setKey(null);
        if (!e.currentTarget.contains(e.relatedTarget)) setLast(null);
      }}
    >
      <canvas ref={canvas} className="lm-seats__row" aria-hidden="true" />
      {forms.map(({ id, name }, i) => (
        <button
          key={id}
          ref={(el) => {
            if (el) seats.current.set(id, el);
            else seats.current.delete(id);
          }}
          type="button"
          role="radio"
          aria-checked={id === chosen}
          tabIndex={id === stop ? 0 : -1}
          className="lm-seat"
          style={{ "--lm-seat-order": i } as CSSProperties}
          data-card={id}
          data-near={id === near || undefined}
          data-away={id === away || undefined}
          data-empty={missing.has(id) || undefined}
          onFocus={(e) => {
            setLast(id);
            // after a click the focus stays here and the hand goes away: only the keyboard's focus is a hand
            if (e.currentTarget.matches(":focus-visible")) setKey(id);
          }}
          onClick={() => onTry(id)}
        >
          <span className="lm-seat__name">
            <bdi>{name}</bdi>
          </span>
          <span className="lm-seat__mark" aria-hidden={id !== away}>
            <svg viewBox="0 0 86 100" aria-hidden="true">
              <ellipse cx="43" cy="50" rx="42" ry="49" pathLength="1" />
            </svg>
            <span className="lm-seat__use" dir="auto">
              {use}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
