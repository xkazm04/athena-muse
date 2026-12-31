// The trusted frame (ADR 0218): anything that leaves the computer or changes something outside the conversation waits
// here for a signature. It stands on the line she and the person share, in the page's own light: hers above it, what is
// asked and what is known of it; everything else that waits as beads on it; below it the person's own stroke, drawn
// while it is held.

import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { t } from "../locale/t";
import { useKeepFocus } from "./parts";
import { Checks, End, Facts, goTo, Kicker, Nothing, Shut, Trouble, useSigning, Warned, Words, type Signing } from "./signing";
import { useSheet } from "./state";
import type { SheetItem } from "./types";

/** The layer itself: focus goes into it as it opens, stays on it when a control goes, and goes back as it closes. */
function Layer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const inside = useRef(false);
  useKeepFocus(ref, true, () => document.querySelector<HTMLElement>(".lm-sigcard"));
  useLayoutEffect(() => {
    if (inside.current && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  });
  return (
    <section
      ref={ref}
      className="lm-sheet"
      data-lm-sheet=""
      role="dialog"
      aria-label={t("sheet.label")}
      tabIndex={-1}
      onFocus={() => (inside.current = true)}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) inside.current = false;
      }}
    >
      {children}
    </section>
  );
}

const Title = ({ item }: { item: SheetItem }) => (
  <h2 className="lm-sg-title" dir="auto">
    {item.title}
  </h2>
);

const Does = ({ item }: { item: SheetItem }) => (item.does ? <p className="lm-sg-does">{item.does}</p> : null);

/** What of an item is read, in the order it is read. */
function Reading({ s, item }: { s: Signing; item: SheetItem }) {
  return (
    <>
      <Warned item={item} />
      <Words s={s} item={item} />
      <Facts s={s} item={item} />
      {item.look}
      <Checks item={item} />
    </>
  );
}

/** So many still stand on the line one by one; past them they are counted. */
const BEADS = 24;

function SheetOpen({ project }: { project: SpaceSummary | null }) {
  const s = useSigning(project);
  const { item, items } = s;
  const i = item ? items.findIndex((x) => x.id === item.id) : -1;
  const places = [...new Set(items.map((x) => x.space))];
  const step = (by: number) => {
    const to = items[i + by];
    if (to) goTo(to.id);
  };
  return (
    <Layer>
      <Shut />
      <div className="lm-sg-hers">
        {item ? (
          <div key={item.id} className="lm-sg-in" data-words={item.body !== undefined ? "" : undefined}>
            <header>
              <Kicker s={s} item={item} />
              <Title item={item} />
              <Does item={item} />
            </header>
            <Reading s={s} item={item} />
          </div>
        ) : (
          <Nothing />
        )}
      </div>
      <nav className="lm-sg-string" aria-label={t("sheet.tabs")}>
        {items.length > 1 ? (
          <>
            <button type="button" disabled={i <= 0} aria-label={t("sheet.places.previous")} onClick={() => step(-1)}>
              <i data-back="" />
            </button>
            {items.length <= BEADS ? (
              places.map((space) => {
                const theirs = items.filter((x) => x.space === space);
                return (
                  <span key={space ?? ""} role="group" aria-label={s.where(theirs[0]!) || t("sheet.places.other")}>
                    {theirs.map((x) => (
                      <button key={x.id} type="button" title={x.title} aria-label={x.title} aria-current={x.id === item?.id ? "true" : undefined} data-done={s.receipts[x.id] ? "" : undefined} onClick={() => goTo(x.id)}>
                        <b />
                      </button>
                    ))}
                  </span>
                );
              })
            ) : (
              <span className="lm-sg-at">{t("sheet.places.at", { at: i + 1, n: items.length })}</span>
            )}
            <button type="button" disabled={i >= items.length - 1} aria-label={t("sheet.places.next")} onClick={() => step(1)}>
              <i />
            </button>
          </>
        ) : null}
      </nav>
      {item ? (
        <div className="lm-sg-yours">
          <Trouble s={s} item={item} />
          <End s={s} item={item} />
        </div>
      ) : null}
    </Layer>
  );
}

export function Sheet({ project }: { project: SpaceSummary | null }) {
  const open = useSheet((s) => s.open);
  return open ? <SheetOpen key={project?.id ?? ""} project={project} /> : null;
}
