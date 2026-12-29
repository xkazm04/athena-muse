// A place for her on a page (ADR 0116): an empty element, which she fills once she is there. What the page shows
// before that is the page's own. There is one of her: with two places at once the one that came last has her, and when
// that one goes she is back in the one before it.

import { useLayoutEffect, useRef } from "react";
import type { SeatId, Stand } from "./scene";
import { useHer } from "./store";

interface Place {
  id: SeatId;
  el: HTMLElement;
  stand: { current: Stand | undefined };
}
/** The places there are now, the last to come last. */
const places: Place[] = [];

export function Seat({ id, stand }: { id: SeatId; stand?: Stand }) {
  const ref = useRef<HTMLDivElement>(null);
  const her = useHer((s) => s.her);
  const seen = useHer((s) => s.seen === id);
  const latest = useRef(stand);
  latest.current = stand;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !her) return;
    const place = { id, el, stand: latest };
    places.push(place);
    her.sit(id, el, latest.current);
    return () => {
      places.splice(places.indexOf(place), 1);
      her.leave(el);
      if (useHer.getState().seen === id) useHer.setState({ seen: null });
      const back = places.at(-1);
      if (back && !her.seat) her.sit(back.id, back.el, back.stand.current);
    };
  }, [her, id]);

  useLayoutEffect(() => {
    if (stand && her?.seat === id) her.stand(stand);
  }, [her, id, stand]);

  return <div ref={ref} className="lm-her" data-seat={id} data-seen={seen || undefined} aria-hidden="true" />;
}
