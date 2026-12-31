// A device that asks to be let in, and a project another computer of the person offers: each is told as a notice wherever
// the person is (ADR 0227), and its one press opens the card, where it says who, from where and what it may do. The yes is
// only on the card (ADR 0201), and wakes a moment after the card came. A page that shows a request itself has it alone
// (asks.ts).

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { create } from "zustand";
import type { BothOffer } from "../../../lib/contract";
import type { PendingView } from "../../../lib/fleet";
import { OfferCard, offerWords } from "../../both/OfferCard";
import { followOffers, keyOf, lookAt, showOffer, useOffers } from "../../both/offers";
import { t } from "../../locale/t";
import { useNotice } from "../../notices/store";
import { Icon, useKeepFocus } from "../../shell/parts";
import { followWaiting, useShown } from "./asks";
import { DeviceGlyph, PendingCard, type DevicesModel } from "./parts";
import { isArmed, useDevices } from "./store";
import { asksWords } from "./words";
import "./devices.css";

/** The card that is open, by what it is about. */
const useOpened = create<{ id: string | null }>()(() => ({ id: null }));
const open = (id: string | null) => useOpened.setState({ id });

const askId = (row: PendingView) => `device ${row.pairing_id}`;
const offerId = (offer: BothOffer) => `offer ${keyOf(offer)}`;

export function Waiting() {
  useEffect(followWaiting, []);
  useEffect(followOffers, []);
  useEffect(() => () => open(null), []);
  const offers = useOffers((s) => s.offers);
  const pending = useDevices((s) => s.view?.pending) ?? [];
  const shown = useShown((s) => s.ids);
  const id = useOpened((s) => s.id);
  const row = pending.find((p) => askId(p) === id && !shown[p.pairing_id]);
  const offer = offers.find((o) => offerId(o) === id);
  // answered, lapsed or shown by the page: the same one coming again opens nothing by itself
  const lost = id !== null && !row && !offer;
  useEffect(() => {
    if (lost) open(null);
  }, [lost]);
  return (
    <>
      {pending.map((p) => (p === row || shown[p.pairing_id] ? null : <Asks key={p.pairing_id} row={p} />))}
      {offers.map((o) => (o === offer ? null : <Offers key={keyOf(o)} offer={o} />))}
      {row ? <AskCard key={row.pairing_id} row={row} /> : offer ? <Offer key={keyOf(offer)} offer={offer} /> : null}
    </>
  );
}

const look = (run: () => void) => ({ label: () => t("both.offer.look"), run, then: "stays" as const });

function Asks({ row }: { row: PendingView }) {
  const connect = useDevices((s) => s.view?.connect);
  useNotice({
    id: askId(row),
    kind: "asks",
    urgency: "stays",
    keeps: true,
    words: () => asksWords(row, connect),
    detail: () => (row.address ? t("settings.devices.pending.from", { address: row.address }) : t("settings.devices.pending.fromUnknown")),
    acts: [look(() => open(askId(row)))],
  });
  return null;
}

function Offers({ offer }: { offer: BothOffer }) {
  useNotice({
    id: offerId(offer),
    kind: "asks",
    urgency: "stays",
    keeps: true,
    words: () => offerWords(offer),
    acts: [
      look(() => {
        open(offerId(offer));
        void lookAt(offer);
      }),
    ],
  });
  return null;
}

/** The arm delay in steps nobody waits for. */
const BEAT_MS = 200;

function AskCard({ row }: { row: PendingView }) {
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
    <Asked label={t("settings.devices.float")} glyph={<DeviceGlyph kind={row.kind} />}>
      <PendingCard model={model} row={row} now={now} floats />
    </Asked>
  );
}

function Offer({ offer }: { offer: BothOffer }) {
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
    <Asked label={t("both.offer.label")} glyph={<DeviceGlyph kind="pc" />}>
      <OfferCard offer={offer} now={now} />
    </Asked>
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

const STOPS = "button:not(:disabled), input:not(:disabled), a[href]";

/** The card the person opened, over the page. Closed without an answer, what asks waits as a notice again. */
function Asked({ label, glyph, children }: { label: string; glyph: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  // the notice that opened it is gone meanwhile: the keyboard goes back to the place in the bar
  useKeepFocus(box, true, () => document.querySelector<HTMLElement>(".lm-nt-chip"));
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation(); // no key of the page behind it
    if (e.key === "Escape") {
      e.preventDefault();
      return open(null);
    }
    if (e.key !== "Tab") return;
    const all = [...box.current!.querySelectorAll<HTMLElement>(STOPS)];
    const at = document.activeElement;
    if (at !== (e.shiftKey ? all[0] : all.at(-1)) && !(e.shiftKey && at === box.current)) return;
    e.preventDefault();
    (e.shiftKey ? all.at(-1) : all[0])?.focus();
  };
  return (
    <div className="lm-dv-over" onMouseDown={(e) => e.target === e.currentTarget && open(null)}>
      <div ref={box} className="lm-dv-asked" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} onKeyDown={onKeyDown}>
        <span className="lm-st-mark" data-warn="">
          {glyph}
        </span>
        <h3 id={id}>{label}</h3>
        <button type="button" className="lm-x" aria-label={t("pop.close")} onClick={() => open(null)}>
          {Icon.x}
        </button>
        <div className="lm-dv-asked__card">{children}</div>
      </div>
    </div>
  );
}
