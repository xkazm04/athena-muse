// What waits for a signature, one after the other where the person is told of it, in the bar's list (ADR 0231). It is the
// trusted frame in a small form: made of the same parts (signing.tsx), with everything that is read before a yes, held as
// there and decided as there (items.tsx). One press opens it on the page (Sheet.tsx).

import { useEffect } from "react";
import { t } from "../locale/t";
import { Checks, End, Facts, goTo, Kicker, Trouble, useSigning, Warned, Words } from "./signing";
import { closePop, closeSheet, openSheet, useSheet } from "./state";

/** So long what came of one stands there before the next does. */
export const NEXT_MS = 1800;

export function Signs() {
  const s = useSigning(null);
  const { item, items, others } = s;
  const next = others[0]?.id;
  // what came of a decision stays while this is there, as it does on the page
  useEffect(() => {
    useSheet.setState({ beside: true });
    return () => {
      useSheet.setState({ beside: false });
      if (!useSheet.getState().open) closeSheet();
    };
  }, []);
  // signed or declined: the next one comes by itself
  const done = !!s.done;
  useEffect(() => {
    if (!done) return;
    const on = setTimeout(() => (next ? goTo(next) : closeSheet()), NEXT_MS);
    return () => clearTimeout(on);
  }, [done, next, item?.id]);
  if (!item) return null;
  // the one that is read, among those that still wait: what was decided before it is over
  const left = items.filter((x) => x.id === item.id || others.includes(x));
  const n = Math.max(left.length, 1);
  const i = Math.max(left.findIndex((x) => x.id === item.id), 0);
  const step = (by: number) => goTo(left[(i + by + n) % n]!.id);
  return (
    <section className="lm-signs" aria-label={t("sheet.label")}>
      <header>
        <span>{n > 1 ? t("sheet.places.at", { at: i + 1, n }) : t("notices.sign", { n: 1 })}</span>
        {n > 1 ? (
          <>
            <button type="button" aria-label={t("sheet.places.previous")} onClick={() => step(-1)}>
              <i data-back="" />
            </button>
            <button type="button" aria-label={t("sheet.places.next")} onClick={() => step(1)}>
              <i />
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="lm-sg-link"
          onClick={() => {
            closePop();
            openSheet(item.id);
          }}
        >
          {t("sign.page")}
        </button>
      </header>
      <div key={item.id} className="lm-signs__read">
        <Kicker s={s} item={item} />
        <h2 className="lm-sg-title" dir="auto">
          {item.title}
        </h2>
        {item.does ? <p className="lm-sg-does">{item.does}</p> : null}
        <Warned item={item} />
        <Words s={s} item={item} />
        <Facts s={s} item={item} />
        {item.look}
        <Checks item={item} />
      </div>
      <div className="lm-sg-yours">
        <Trouble s={s} item={item} />
        <End s={s} item={item} />
      </div>
    </section>
  );
}
