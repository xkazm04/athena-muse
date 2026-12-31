// A device that asks to be let in, and a project another computer of the person offers: each is told as a notice wherever
// the person is, and answered in it (ADR 0233): who, from where and what it may do stand there, with the yes and the no.
// The yes wakes a moment after all of it came before the person, or moved (ADR 0201). A page that shows a request itself
// has it alone (asks.ts).

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { BothOffer } from "../../../lib/contract";
import type { PendingView } from "../../../lib/fleet";
import { OfferCard, offerWords } from "../../both/OfferCard";
import { followOffers, keyOf, lookAt, showOffer, useOffers } from "../../both/offers";
import { t } from "../../locale/t";
import { type AnswerProps, useNotice } from "../../notices/store";
import { followWaiting, useShown } from "./asks";
import { PendingCard } from "./parts";
import { isArmed, useDevices } from "./store";
import { asksWords } from "./words";
import "./devices.css";

export function Waiting() {
  useEffect(followWaiting, []);
  useEffect(followOffers, []);
  const offers = useOffers((s) => s.offers);
  const pending = useDevices((s) => s.view?.pending) ?? [];
  const shown = useShown((s) => s.ids);
  return (
    <>
      {pending.map((p) => (shown[p.pairing_id] ? null : <Asks key={p.pairing_id} row={p} />))}
      {offers.map((o) => (
        <Offers key={keyOf(o)} offer={o} />
      ))}
    </>
  );
}

function Asks({ row }: { row: PendingView }) {
  const connect = useDevices((s) => s.view?.connect);
  const { pairing_id: id } = row;
  const Answer = useMemo(() => (props: AnswerProps) => <Device id={id} {...props} />, [id]);
  useNotice({
    id: `device ${id}`,
    kind: "asks",
    urgency: "stays",
    keeps: true,
    words: () => asksWords(row, connect),
    detail: () => (row.address ? t("settings.devices.pending.from", { address: row.address }) : t("settings.devices.pending.fromUnknown")),
    Answer,
  });
  return null;
}

function Offers({ offer }: { offer: BothOffer }) {
  const key = keyOf(offer);
  const Answer = useMemo(() => (props: AnswerProps) => <Offer id={key} {...props} />, [key]);
  useNotice({ id: `offer ${key}`, kind: "asks", urgency: "stays", keeps: true, words: () => offerWords(offer), Answer });
  return null;
}

/** The arm delay in steps nobody waits for. */
const BEAT_MS = 200;

/** It comes before them here and now, and again when it moves or they come back to the window: the press that brought them,
 *  or that was meant for what stood there before, is no yes. */
function useComes(at: string, show: () => void): void {
  const [come] = useState(() => ({ show }));
  come.show = show;
  useLayoutEffect(() => {
    const again = () => come.show();
    again();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [at, come]);
}

function Device({ id, at }: AnswerProps & { id: string }) {
  const state = useDevices();
  const now = useBeat(state.seenAt[id]);
  useComes(at, () => useDevices.getState().show(id));
  const row = state.view?.pending.find((p) => p.pairing_id === id);
  return row ? <PendingCard model={{ state, now, actions: state }} row={row} now={now} floats /> : null;
}

function Offer({ id, at }: AnswerProps & { id: string }) {
  const offer = useOffers((s) => s.offers.find((o) => keyOf(o) === id));
  const now = useBeat(useOffers((s) => s.drafts[id]?.seenAt));
  // its folder here and how runs work there are read as it comes before them, once
  useEffect(() => {
    if (offer && !useOffers.getState().drafts[id]?.look) void lookAt(offer);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps -- the same offer as it is read again
  useComes(at, () => useOffers.getState().drafts[id]?.seenAt !== undefined && showOffer(id));
  return offer ? <OfferCard offer={offer} now={now} /> : null;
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
