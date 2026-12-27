// A place for her on a page (ADR 0116): an empty element, which she fills once she is there. What the page shows
// before that is the page's own.

import { useLayoutEffect, useRef } from "react";
import type { SeatId, Stand } from "./scene";
import { useHer } from "./store";

export function Seat({ id, stand }: { id: SeatId; stand?: Stand }) {
  const ref = useRef<HTMLDivElement>(null);
  const her = useHer((s) => s.her);
  const seen = useHer((s) => s.seen === id);
  const first = useRef(stand);
  first.current = stand;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !her) return;
    her.sit(id, el, first.current);
    return () => {
      her.leave(el);
      if (useHer.getState().seen === id) useHer.setState({ seen: null });
    };
  }, [her, id]);

  useLayoutEffect(() => {
    if (stand && her?.seat === id) her.stand(stand);
  }, [her, id, stand]);

  return <div ref={ref} className="lm-her" data-seat={id} data-seen={seen || undefined} aria-hidden="true" />;
}
