// The one quiet card over whatever page is open while a device asks to be let in: who, from where, what it may do, yes or
// no. A project another computer of the person offers has its card in the same place, after the devices that ask. It takes no focus and covers no dialog; Tab reaches it after the bar. A page that shows a request itself has it
// alone (asks.ts).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { BothOffer } from "../../../lib/contract";
import type { PendingView } from "../../../lib/fleet";
import { OfferCard, offerWords } from "../../both/OfferCard";
import { followOffers, keyOf, showOffer, useOffers } from "../../both/offers";
import { t } from "../../locale/t";
import { DeviceGlyph, PendingCard, type DevicesModel } from "./parts";
import { isArmed, useDevices } from "./store";
import { followWaiting, useShown } from "./asks";
import { asksWords } from "./words";
import "./devices.css";

export function Waiting() {
  useEffect(followWaiting, []);
  useEffect(followOffers, []);
  const offers = useOffers((s) => s.offers);
  // the one being read stays, whatever comes
  const offer = useOffers((s) => s.offers.find((o) => s.drafts[keyOf(o)]?.look) ?? s.offers[0]);
  const pending = useDevices((s) => s.view?.pending);
  const shown = useShown((s) => s.ids);
  if (!pending?.length) return offer ? <Offer key={keyOf(offer)} offer={offer} more={offers.length - 1} /> : null;
  if (pending.some((p) => shown[p.pairing_id])) return null;
  const row = [...pending].sort((a, b) => a.expires_at.localeCompare(b.expires_at) || a.pairing_id.localeCompare(b.pairing_id))[0]!;
  return <Card key={row.pairing_id} row={row} more={pending.length - 1} />;
}

/** The arm delay in steps nobody waits for. */
const BEAT_MS = 200;

function Card({ row, more }: { row: PendingView; more: number }) {
  const id = row.pairing_id;
  const state = useDevices();
  const now = useBeat(state.seenAt[id]);

  // it comes before them here and now, and again when they come back to the window: the press that brought them is no yes
  useLayoutEffect(() => {
    const show = () => useDevices.getState().show(id);
    show();
    window.addEventListener("focus", show);
    return () => window.removeEventListener("focus", show);
  }, [id]);
  const model: DevicesModel = { state, now, actions: state };
  return (
    <Float label={t("settings.devices.float")} said={asksWords(row, state.view?.connect)} glyph={<DeviceGlyph kind={row.kind} />} more={more}>
      <PendingCard model={model} row={row} now={now} floats />
    </Float>
  );
}

function Offer({ offer, more }: { offer: BothOffer; more: number }) {
  const key = keyOf(offer);
  const seenAt = useOffers((s) => s.drafts[key]?.seenAt);
  const now = useBeat(seenAt);
  // they come back to the window: the press that brought them is no yes
  useEffect(() => {
    const show = () => useOffers.getState().drafts[key]?.seenAt !== undefined && showOffer(key);
    window.addEventListener("focus", show);
    return () => window.removeEventListener("focus", show);
  }, [key]);
  return (
    <Float label={t("both.offer.label")} said={offerWords(offer)} glyph={<DeviceGlyph kind="pc" />} more={more}>
      <OfferCard offer={offer} now={now} />
    </Float>
  );
}

/** The time, moving until what was shown at `seenAt` may be agreed to. */
function useBeat(seenAt: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  const armed = seenAt === undefined || isArmed(seenAt, now); // nothing to agree to yet: nothing moves
  useEffect(() => {
    if (armed) return;
    const beat = setInterval(() => setNow(Date.now()), BEAT_MS);
    return () => clearInterval(beat);
  }, [armed]);
  return now;
}

/** The card's frame: `said` is read out once, `more` counts those that wait after it. */
function Float({ label, said, glyph, more, children }: { label: string; said: string; glyph: ReactNode; more: number; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  // answered and gone: the keyboard goes back to where it came from
  const from = useRef<HTMLElement | null>(null);
  const inside = useRef(false);
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      const at = document.activeElement;
      if (inside.current && (at === document.body || el?.contains(at)) && from.current?.isConnected) from.current.focus({ preventScroll: true });
    };
  }, []);

  return (
    <aside
      ref={box}
      className="lm-dv-float"
      aria-label={label}
      data-apart=""
      onFocus={(e) => {
        inside.current = true;
        if (e.relatedTarget instanceof HTMLElement && !box.current?.contains(e.relatedTarget)) from.current = e.relatedTarget;
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) inside.current = false;
      }}
      // the page behind it has keys of its own
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.stopPropagation()}
    >
      <p className="lm-dv-float__said" role="status">
        {said}
      </p>
      <span className="lm-st-mark" data-warn="">
        {glyph}
      </span>
      <div>
        {children}
        {more ? <p className="lm-st-hint">{t("settings.devices.float.more", { n: more })}</p> : null}
      </div>
    </aside>
  );
}
