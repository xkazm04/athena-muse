// What is asked and how it is signed, over the whole window (ADR 0237), in the form of the first meeting: her, her line and
// her words. Three ways of it are being tried; a build shows the first.
//
//   asks    she stands on the line in the middle and asks; what is signed hangs from it, and under it one button is held
//   beside  she stands at one side as at home; beside her everything is read from top to bottom, and the button is on her line
//   line    only the words; the line across the window is what is held

import "./ways.css";
import { type ComponentType, useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { localKey } from "../../lib/local";
import { liesAt, useBox, useVeil } from "../her/lies";
import { Material } from "../her/Material";
import { Seat } from "../her/Seat";
import type { MessageKey } from "../locale/t";
import { t } from "../locale/t";
import { Checks, End, Facts, goTo, Kicker, Trouble, Warned, Words, type Signing } from "./signing";
import { Tabs } from "./Tryout";
import type { SheetItem } from "./types";

interface WayProps {
  s: Signing;
  item: SheetItem;
}

/** What is asked, in her words: the largest on the page, and never larger than it has to be. */
function Asked({ s, item }: WayProps) {
  return (
    <header className="lm-sgn-asked">
      <Kicker s={s} item={item} />
      <h2 className="lm-sg-title" dir="auto">
        {item.title}
      </h2>
      {item.does ? <p className="lm-sg-does">{item.does}</p> : null}
    </header>
  );
}

const Held = ({ s, item }: WayProps) => (
  <div className="lm-sg-yours">
    <Trouble s={s} item={item} />
    <End s={s} item={item} />
  </div>
);

/** So many still stand on the line one by one; past them they are counted. */
const BEADS = 24;

/** The others that wait, on the line, each project's together; and the way from one to the next. */
function Others({ s, item, few }: WayProps & { few?: boolean }) {
  const { items } = s;
  const i = items.findIndex((x) => x.id === item.id);
  const places = [...new Set(items.map((x) => x.space))];
  const step = (by: number) => {
    const to = items[i + by];
    if (to) goTo(to.id);
  };
  return (
    <nav className="lm-sg-string" aria-label={t("sheet.tabs")}>
      {items.length > 1 ? (
        <>
          <button type="button" disabled={i <= 0} aria-label={t("sheet.places.previous")} onClick={() => step(-1)}>
            <i data-back="" />
          </button>
          {!few && items.length <= BEADS ? (
            places.map((space) => {
              const theirs = items.filter((x) => x.space === space);
              return (
                <span key={space ?? ""} role="group" aria-label={s.where(theirs[0]!) || t("sheet.places.other")}>
                  {theirs.map((x) => (
                    <button key={x.id} type="button" title={x.title} aria-label={x.title} aria-current={x.id === item.id ? "true" : undefined} data-done={s.receipts[x.id] ? "" : undefined} onClick={() => goTo(x.id)}>
                      <b />
                    </button>
                  ))}
                </span>
              );
            })
          ) : i < 0 ? null : (
            <span className="lm-sg-at">{t("sheet.places.at", { at: i + 1, n: items.length })}</span>
          )}
          <button type="button" disabled={i >= items.length - 1} aria-label={t("sheet.places.next")} onClick={() => step(1)}>
            <i />
          </button>
        </>
      ) : null}
    </nav>
  );
}

// ---------- she asks ----------

function Asks({ s, item }: WayProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { w, h } = useBox(ref, { w: 1440, h: 900 });
  // a warning takes room under the line, so the line stands higher
  const line = (h < 800 ? 0.43 : 0.46) - (item.checks.some((c) => c.warn) ? 0.05 : 0);
  const lies = useMemo(() => liesAt(w, h, { line, x: 0.5, high: 1.2, under: 0, wide: 0.24 }), [w, h, line]);
  useVeil(w * 0.16, lies.ly - 124, w * 0.84, lies.ly);
  return (
    <div ref={ref} className="lm-sgn" data-way="asks" data-words={item.body !== undefined ? "" : undefined} style={{ gridTemplateRows: `${Math.round(lies.ly)}px minmax(0, 1fr) auto` }}>
      <Seat id="home" stand={lies.stand} />
      <Asked key={`a${item.id}`} s={s} item={item} />
      <div className="lm-sgn-hangs">
        <Others s={s} item={item} />
        <div key={item.id} className="lm-sg-in">
          <Words s={s} item={item} />
          <Warned item={item} />
          <div className="lm-sgn-card">
            <Facts s={s} item={item} />
            {item.look}
          </div>
          <Checks item={item} />
        </div>
      </div>
      <Held s={s} item={item} />
    </div>
  );
}

// ---------- beside her ----------

function Beside({ s, item }: WayProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { w, h } = useBox(ref, { w: 1440, h: 900 });
  const foot = h < 800 ? 148 : 168;
  const line = (h - foot) / h;
  const lies = useMemo(() => liesAt(w, h, { line, x: 0.205, high: 0.94, under: h * 0.022, wide: 0.19 }), [w, h, line]);
  useVeil(w * 0.4, 0, w, lies.ly, true);
  return (
    <div ref={ref} className="lm-sgn" data-way="beside" style={{ gridTemplateRows: `minmax(0, 1fr) ${foot}px` }}>
      <Seat id="home" stand={lies.stand} />
      <Material />
      <div className="lm-sgn-reads">
        <div key={item.id} className="lm-sg-in">
          <Asked s={s} item={item} />
          <Warned item={item} />
          <Words s={s} item={item} />
          <Facts s={s} item={item} />
          {item.look}
          <Checks item={item} />
        </div>
      </div>
      <div className="lm-sgn-foot">
        <Others s={s} item={item} few />
        <Held s={s} item={item} />
      </div>
    </div>
  );
}

// ---------- the line is held ----------

function Line({ s, item }: WayProps) {
  return (
    <div className="lm-sgn" data-way="line">
      <Material />
      <div className="lm-sgn-reads">
        <div key={item.id} className="lm-sg-in">
          <Asked s={s} item={item} />
          <Warned item={item} />
          <Words s={s} item={item} />
          <Facts s={s} item={item} />
          {item.look}
          <Checks item={item} />
        </div>
      </div>
      <Held s={s} item={item} />
      <Others s={s} item={item} few />
    </div>
  );
}

// ---------- which one is looked at ----------

interface Way {
  id: string;
  label: MessageKey;
  Shows: ComponentType<WayProps>;
}
const WAYS: readonly [Way, ...Way[]] = [
  { id: "asks", label: "sign.try.asks", Shows: Asks },
  { id: "beside", label: "sign.try.beside", Shows: Beside },
  { id: "line", label: "sign.try.line", Shows: Line },
];

const COMPARES = import.meta.env.DEV && import.meta.env.MODE !== "test";
const KEY = localKey("athena.sign.way");
const useWay = create<{ id: string }>()(() => {
  try {
    return { id: (COMPARES && localStorage.getItem(KEY)) || WAYS[0].id };
  } catch {
    return { id: WAYS[0].id }; // storage may be blocked
  }
});

export function Shown(props: WayProps) {
  const id = useWay((x) => x.id);
  useEffect(() => {
    try {
      if (COMPARES) localStorage.setItem(KEY, id);
    } catch {
      // it is chosen for as long as the window is there
    }
  }, [id]);
  const { Shows } = WAYS.find((x) => x.id === id) ?? WAYS[0];
  return (
    <>
      {COMPARES ? <Tabs of="sign.try" tabs={WAYS.map((x) => ({ id: x.id, label: x.label, on: x.id === id, go: () => useWay.setState({ id: x.id }) }))} /> : null}
      <Shows {...props} />
    </>
  );
}
