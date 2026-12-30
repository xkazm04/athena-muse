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
import { aboveOf, withAdded, type Lit, type Tone, type ImpactHow } from "./design";
import { impactOf, partsOf } from "./impact";
import { Ring, type RingHands } from "./Ring";
import { Trial, TRIED } from "./seats/Trial";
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
const HOW: Record<ImpactHow, Tone> = { clash: "bad", again: "you", changes: "cool", helps: "soft" };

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
  const found = shown ? null : impact;
  const plain = useMemo(() => aboveOf(lab), [lab]);
  const design = useMemo(() => withAdded(plain, found?.added ?? []), [plain, found]);
  const touched = useMemo<readonly Lit[]>(() => found?.hits.map((h) => ({ id: h.id, tone: HOW[h.how] })) ?? [], [found]);
  const answer = (without: readonly string[]) => {
    const { take, leave } = partsOf(lab, without);
    onParts(take, leave);
  };
  const middle = useStanding((s) => s.middle);
  const hands = useRef<RingHands>(null);
  const saying = useMemo(() => (shown ? sayingOf(shown, lab, again) : null), [shown, lab, again]);
  const root = useRef<HTMLDivElement>(null);
  const [high, setHigh] = useState(0);
  useLayoutEffect(() => setHigh(root.current?.clientHeight ?? 0), [free, dock]);
  const insets = useMemo<Insets>(() => {
    const rtl = document.documentElement.dir === "rtl";
    return { top: OVER, bottom: Math.max(0, high - free - OVER), left: rtl ? dock : 0, right: rtl ? 0 : dock };
  }, [high, free, dock]);

  // whoever moves the map without a hand on it lights this instead: the map under it stays where the person left it
  const say = useRef(onShown);
  say.current = onShown;
  useEffect(() => {
    const led = (ids: readonly string[]) => say.current(ids.length ? { of: "led", ids } : null);
    const lead: Lead = {
      begin: () => say.current(null),
      show: (ids, near) => {
        led(ids);
        if (!ids.length && near === "whole") hands.current?.look([]);
      },
      depth: () => undefined,
      zoom: (by) => hands.current?.zoom(by > 0 ? 1.7 : 1 / 1.7),
      read: (id) => led(id ? [id] : []),
      back: () => show("canvas"),
      held: () => false,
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
      else show("canvas");
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [under, shown, onShown]);
  useEffect(() => {
    if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>(".lm-above-ring")?.focus({ preventScroll: true });
  }, []);

  const go = (id: string) => goFromAbove(lab, id);
  const leave = () => onParts([], lab.offer!.parts.map((p) => p.id));
  const lit = saying?.lit ?? touched;
  const tried = TRIED ? <Trial design={plain} at={middle ?? HEART} impact={found} lit={saying?.lit ?? NO_LIT} insets={insets} onGo={go} onAbout={(ids) => ids.forEach(onAbout)} onAnswer={() => writeAsk()} onTake={answer} onLeave={leave} /> : null;
  return (
    <div ref={root} className="lm-above" role="region" aria-label={t("lab.map.view.above")}>
      {tried ?? <Ring design={design} at={middle ?? HEART} lit={lit} onGo={go} onBeside={() => shown && onShown(null)} insets={insets} hands={hands} />}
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
                {t("lab.open.with")}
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
      {found && !tried ? (
        <section key={found.id} className="lm-above-said" style={{ insetBlockStart: insets.top + 14 }} aria-live="polite">
          <h2 dir="auto">{found.said}</h2>
          <p dir="auto">{found.says}</p>
          {found.ask ? (
            <p data-you="" dir="auto">
              {found.ask}
            </p>
          ) : null}
          <div>
            <button type="button" onClick={() => answer([])}>
              {t("lab.above.take")}
            </button>
            <button type="button" onClick={leave}>
              {t("lab.offer.leave")}
            </button>
          </div>
        </section>
      ) : null}
      {tried ? null : <p className="lm-above-key" style={{ insetBlockEnd: insets.bottom + 12 }} aria-hidden="true">
        <span>
          <i data-state="kept" />
          {t("lab.above.kept")}
        </span>
        <span>
          <i data-state="draft" />
          {t("lab.above.draft")}
        </span>
        <span>
          <i data-state="open" />
          {t("lab.above.open")}
        </span>
        {design.places.some((p) => p.state === "empty") ? (
          <span>
            <i data-state="empty" />
            {t("lab.above.empty")}
          </span>
        ) : null}
      </p>}
    </div>
  );
}
