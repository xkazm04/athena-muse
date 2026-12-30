// From above, in the lab: all of the design as a round tree over the map, which waits under it as it was left. What waits for
// the person and what Athena speaks of is lit here while this is open; a press on a place goes back to the map, to it.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Lab } from "../../../lib/contract";
import type { Insets } from "../../canvas/types";
import { t } from "../../locale/t";
import { writeAsk } from "../../shell/state";
import { leadOver, useLead, type Lead } from "../mind/lead";
import { HEART } from "../mind/tree";
import type { Again } from "../views/again";
import { show } from "../views/Switch";
import { Above } from "./Above";
import { aboveOf, type AboveHands, type Lit } from "./design";
import { impactOf, partsOf } from "./impact";
import { sayingOf, type Shown } from "./shown";
import { useStanding } from "./standing";

export interface AboveViewProps {
  lab: Lab;
  again: Again;
  shown: Shown | null;
  onShown: (shown: Shown | null) => void;
  /** Answers her offer: these parts are taken, those left. */
  onParts: (take: readonly string[], leave: readonly string[]) => void;
  /** Puts it into the question box. */
  onAbout: (id: string) => void;
  /** Px of the window over the line under the design, and px her panel takes at the end of it. */
  free: number;
  dock: number;
  /** A page lies over it: Escape is that page's. */
  under: boolean;
}

/** Px it reaches out over its place at the top (above.css). */
const OVER = 6;
const NO_LIT: readonly Lit[] = [];

/** To a place on the map: one with something in it stands in the middle there, an end is read beside its like. The map is
 *  led itself: this view is led in its place until it is gone. */
export function goFromAbove(lab: Lab, id: string): void {
  show("canvas");
  if (id === HEART) return useStanding.getState().step?.(null);
  if (lab.areas.some((a) => a.id === id) || lab.points.some((p) => p.under === id)) return useStanding.getState().step?.(id);
  const lead = useLead.getState().map;
  const [, of] = id.startsWith("none:") ? id.split(":") : [];
  lead?.begin("theirs");
  if (of) lead?.show([of], "area");
  else lead?.read(id);
}

export function AboveView({ lab, again, shown, onShown, onParts, onAbout, free, dock, under }: AboveViewProps) {
  // something new she offers stands on it already, with all it touches lit, until it is taken or left
  const impact = useMemo(() => impactOf(lab), [lab]);
  // what she speaks of is lit on it; a list, or a text that is read, stands in its place
  const found = shown && (shown.of !== "led" || shown.read) ? null : impact;
  const design = useMemo(() => aboveOf(lab), [lab]);
  const answer = (without: readonly string[]) => {
    const { take, leave } = partsOf(lab, without);
    onParts(take, leave);
  };
  const leave = () => onParts([], (lab.offer?.parts ?? []).map((p) => p.id));
  const middle = useStanding((s) => s.middle);
  const hands = useRef<AboveHands>(null);
  const saying = useMemo(() => (shown ? sayingOf(shown, lab, again) : null), [shown, lab, again]);
  const root = useRef<HTMLDivElement>(null);
  const [high, setHigh] = useState(0);
  useLayoutEffect(() => setHigh(root.current?.querySelector(".lm-above")?.clientHeight ?? 0), [free, dock]);
  const insets = useMemo<Insets>(() => {
    const rtl = document.documentElement.dir === "rtl";
    return { top: OVER, bottom: Math.max(0, high - free - OVER), left: rtl ? dock : 0, right: rtl ? 0 : dock };
  }, [high, free, dock]);

  // whoever moves the map without a hand on it lights this instead: the map under it stays where the person left it
  const say = useRef(onShown);
  say.current = onShown;
  const touched = useMemo(() => new Set(found ? [...found.hits.map((h) => h.id), ...found.added.map((p) => p.id)] : []), [found]);
  const now = useRef({ touched, found, answer, leave, shown });
  now.current = { touched, found, answer, leave, shown };
  const held = useRef(false);
  useEffect(() => {
    const led = (ids: readonly string[], read = false) => say.current(ids.length ? { of: "led", ids, ...(read ? { read } : {}) } : null);
    const lead: Lead = {
      begin: () => {
        held.current = false;
        say.current(null);
      },
      show: (ids, near) => {
        led(ids);
        if (ids.length || near === "whole") hands.current?.show(ids, near !== "whole");
      },
      // how much of it is unfolded is the map's own
      depth: (d) => {
        show("canvas");
        useLead.getState().map?.depth(d);
      },
      zoom: (by) => hands.current?.zoom(by > 0 ? 1.7 : 1 / 1.7),
      move: (x, y) => hands.current?.move(x, y) ?? false,
      // the tree comes along with what is lit on it
      walk: (which) => {
        say.current(which === "open" ? { of: which, nth: 0 } : { of: which });
        hands.current?.show([], false);
      },
      next: (by) => {
        const { shown } = now.current;
        if (shown?.of !== "open") return false;
        say.current({ of: "open", nth: shown.nth + by });
        return true;
      },
      read: (id) => {
        // what the new thing touches is read with its reason, at its place
        led(id ? [id] : [], !!id && !now.current.touched.has(id));
        if (id) hands.current?.show([id], true);
        else hands.current?.away();
      },
      back: () => {
        if (!hands.current?.back()) show("canvas");
      },
      held: () => held.current,
      through: () =>
        now.current.found && {
          first: (kind) => hands.current?.through(kind) ?? null,
          next: (by) => hands.current?.next(by) ?? null,
          leaveOut: (out) => hands.current?.leaveOut(out) ?? null,
          take: () => now.current.answer(hands.current?.without() ?? []),
          leave: () => now.current.leave(),
        },
    };
    leadOver(lead);
    return () => leadOver(null);
  }, []);

  // Escape: first the light goes out, then this closes
  useEffect(() => {
    if (under) return;
    const key = (e: globalThis.KeyboardEvent) => {
      const on = e.target instanceof Element ? e.target : null;
      if (e.key !== "Escape" || e.defaultPrevented || on?.closest("input, textarea, [contenteditable], .lm-lab-dock, dialog")) return;
      e.preventDefault();
      e.stopPropagation();
      if (shown) onShown(null);
      else if (!hands.current?.away()) show("canvas");
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [under, shown, onShown]);
  useEffect(() => {
    if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>(".lm-above-ring")?.focus({ preventScroll: true });
  }, []);

  const go = (id: string) => goFromAbove(lab, id);
  const lit = saying?.lit ?? NO_LIT;
  return (
    <div ref={root} className="lm-above-all" role="region" aria-label={t("lab.map.view.above")}>
      <Above
        design={design}
        at={middle ?? HEART}
        impact={found}
        lit={lit}
        insets={insets}
        onGo={go}
        onAbout={(ids) => ids.forEach(onAbout)}
        onAnswer={() => writeAsk()}
        onTake={answer}
        onLeave={leave}
        hands={hands}
        onHand={() => (held.current = true)}
      >
      {saying?.head ? (
        <section key={saying.id ?? saying.head} className="lm-above-said" style={{ insetBlockStart: insets.top + 14 }} aria-live="polite">
          <h2 dir="auto">{saying.head}</h2>
          {saying.text ? <p dir="auto">{saying.text}</p> : null}
          {saying.why.map((w) => (
            <p key={w} data-you="" dir="auto">
              {w}
            </p>
          ))}
          <div>
            {saying.id ? (
              <button type="button" onClick={() => onAbout(saying.id!)}>
                {t(shown?.of === "open" ? "lab.open.with" : "lab.above.about")}
              </button>
            ) : null}
            {saying.id ? (
              <button type="button" onClick={() => go(saying.id!)}>
                {t("lab.above.go")}
              </button>
            ) : null}
            {saying.id && saying.n > 1 && shown?.of === "open" ? (
              <button type="button" onClick={() => onShown({ of: "open", nth: saying.nth + 1 })}>
                {t("lab.above.next", { nth: saying.nth + 1, n: saying.n })}
              </button>
            ) : null}
            {saying.id ? null : (
              <button type="button" onClick={() => onShown(null)}>
                {t("lab.above.done")}
              </button>
            )}
          </div>
        </section>
      ) : null}
      </Above>
    </div>
  );
}
