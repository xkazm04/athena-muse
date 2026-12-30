// A request that waits, wherever the person is in the main window (ADR 0201): the list is read when the window opens
// and whenever a device moves, each new request is told once by Windows while they are away, and a page that shows a
// request itself says so, so that the card over the page is not a second one beside it.

import { useEffect } from "react";
import { create } from "zustand";
import { followBus } from "../../../lib/fleet";
import { notifyAsks } from "../../../lib/notify";
import { useDevices } from "./store";

/** The requests a page shows now, and how many times each. */
export const useShown = create<{ ids: Readonly<Record<string, number>> }>()(() => ({ ids: {} }));

/** While it is drawn, this page shows that request. */
export function useShownHere(pairingId: string, on = true): void {
  useEffect(() => {
    if (!on) return;
    const count = (by: 1 | -1) =>
      useShown.setState(({ ids }) => {
        const { [pairingId]: n = 0, ...rest } = ids;
        return { ids: n + by > 0 ? { ...rest, [pairingId]: n + by } : rest };
      });
    count(1);
    return () => count(-1);
  }, [pairingId, on]);
}

/** The requests that were met, so that each is told once: the ones that came while the person looked are not told later. */
const met = new Set<string>();

function meet(): void {
  for (const { pairing_id: id, name } of useDevices.getState().view?.pending ?? []) {
    if (met.has(id)) continue;
    met.add(id);
    void notifyAsks(name);
  }
}

/**
 * Follow the requests until the returned function is called. The computers' own figures move every few seconds and say
 * nothing of a request, so they are not read for. An Athena without devices is asked once and never followed.
 */
export function followWaiting(): () => void {
  const read = () => void useDevices.getState().load();
  let stop: (() => void) | null = null;
  let over = false;
  const unsubscribe = useDevices.subscribe((s, was) => s.view !== was.view && meet());
  void useDevices
    .getState()
    .load()
    .then(() => {
      meet();
      if (over || useDevices.getState().off) return;
      // a frame that fell between two streams is lost, so each new stream reads the list
      stop = followBus((event) => event.kind !== "vitals.changed" && read(), read);
    });
  return () => {
    over = true;
    unsubscribe();
    stop?.();
  };
}

export function resetWaitingForTests(): void {
  met.clear();
  useShown.setState({ ids: {} });
}
