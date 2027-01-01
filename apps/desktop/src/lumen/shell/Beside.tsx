// What is asked and how it is signed, over the whole window (ADR 0237), in the form of the first meeting: she stands at one
// side as at home; beside her everything is read from top to bottom, and the button stands under her line.

import "./beside.css";
import { useMemo, useRef } from "react";
import { liesAt, useBox, useVeil } from "../her/lies";
import { Material } from "../her/Material";
import { Seat } from "../her/Seat";
import { t } from "../locale/t";
import { Checks, End, Facts, goTo, Kicker, Trouble, Warned, Words, type Signing } from "./signing";
import type { SheetItem } from "./types";

interface Shown {
  s: Signing;
  item: SheetItem;
}

/** What is asked, in her words: the largest on the page, and never larger than it has to be. */
function Asked({ s, item }: Shown) {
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

/** Which one of those that wait this is, and the way from one to the next. */
function Others({ s, item }: Shown) {
  const { items } = s;
  if (items.length < 2) return null;
  const i = items.findIndex((x) => x.id === item.id);
  const step = (by: number) => {
    const to = items[i + by];
    if (to) goTo(to.id);
  };
  return (
    <nav className="lm-sgn-others" aria-label={t("sheet.tabs")}>
      <button type="button" disabled={i <= 0} aria-label={t("sheet.places.previous")} onClick={() => step(-1)}>
        <i data-back="" />
      </button>
      {/* one that was decided elsewhere is not among them any more */}
      {i < 0 ? null : <span>{t("sheet.places.at", { at: i + 1, n: items.length })}</span>}
      <button type="button" disabled={i >= items.length - 1} aria-label={t("sheet.places.next")} onClick={() => step(1)}>
        <i />
      </button>
    </nav>
  );
}

export function Beside({ s, item }: Shown) {
  const ref = useRef<HTMLDivElement>(null);
  const { w, h } = useBox(ref, { w: 1440, h: 900 });
  const foot = h < 800 ? 148 : 168;
  const line = (h - foot) / h;
  const lies = useMemo(() => liesAt(w, h, { line, x: 0.205, high: 0.94, under: h * 0.022, wide: 0.19 }), [w, h, line]);
  useVeil(w * 0.4, 0, w, lies.ly, true);
  return (
    <div ref={ref} className="lm-sgn" style={{ gridTemplateRows: `minmax(0, 1fr) ${foot}px` }}>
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
        <Others s={s} item={item} />
        <div className="lm-sg-yours">
          <Trouble s={s} item={item} />
          <End s={s} item={item} />
        </div>
      </div>
    </div>
  );
}
