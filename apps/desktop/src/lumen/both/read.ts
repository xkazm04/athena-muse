// How a project stands on the person's other computers (ADR 0206), as this window reads it: again whenever the daemon
// says that something of it moved, and the keyboard's place when a button goes with the state it belonged to.

import { useCallback, useEffect, useRef } from "react";
import * as api from "../../lib/api";
import type { BothState, BothView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { useMirrored, type Mirrored } from "../openwork/swarms";

export interface BothHandle {
  /** The data is null where this Athena works with no other device at all; `none`: she does not know this yet. */
  load: Mirrored<BothView | null>;
  reload: () => void;
  put: (view: BothView) => void;
}

const read = async (id: string): Promise<BothView | null> => {
  try {
    return (await api.both(id)) ?? null;
  } catch (e) {
    if (e instanceof DaemonError && e.code?.code === "both.off") return null;
    throw e;
  }
};

export function useBoth(id: string): BothHandle {
  const { load, reload, put, look } = useMirrored<BothView | null>(id, () => read(id), t("both.problem"), true);
  // told of no project, it may be about what another computer can do
  useEffect(() => useMain.subscribe((s, was) => s.offersRev !== was.offersRev && look()), [look]);
  return { load, reload, put: useCallback((view: BothView) => put(() => view), [put]) };
}

const OVER: ReadonlySet<BothState> = new Set(["offered", "declined", "ended"]);
/** The other computers that have it now, whether they can be reached or not. */
export const having = (view: BothView | null) => (view?.devices ?? []).filter((d) => !OVER.has(d.state));

const NEAR: ReadonlySet<BothState> = new Set(["in_step", "catching_up"]);
/** Whether that computer hears of a change soon. */
export const hears = (state: BothState | undefined): boolean => state !== undefined && NEAR.has(state);

/** For a box whose buttons come and go: the keyboard stays in it when the one that was pressed is gone. */
export function useStay<T extends HTMLElement>() {
  const box = useRef<T>(null);
  const inside = useRef(false);
  useEffect(() => {
    if (inside.current && document.activeElement === document.body) box.current?.focus({ preventScroll: true });
  });
  return {
    ref: box,
    tabIndex: -1,
    onFocus: () => void (inside.current = true),
    onBlur: (e: { relatedTarget: EventTarget | null }) => {
      if (e.relatedTarget instanceof Node && !box.current?.contains(e.relatedTarget)) inside.current = false;
    },
  };
}
