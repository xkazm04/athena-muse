// The page of its own that a project added from a folder has (ADR 0240), as the window reads it: which one stands, read when the
// project is opened and again whenever something of it changed. Nothing asks by a clock.

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { FrontView, SpaceSummary } from "../../lib/contract";
import { useMain } from "../../main/store";

export interface FrontHere {
  /** null: the project has none and had none, or the service could not say. */
  view: FrontView | null;
  /** It is not known yet whether there is one: neither of the two is shown before. */
  waits: boolean;
  put: (view: FrontView) => void;
}

/** Only a project on a folder can have one: not a need, and not what was kept from one. */
const mayHave = (project: SpaceSummary | null | undefined): project is SpaceSummary => project?.life === "open" && project.kept_turn === undefined;

export function useFront(project: SpaceSummary | null | undefined): FrontHere {
  const id = mayHave(project) ? project.id : "";
  const rev = useMain((s) => (id ? (s.spaceRevs[id] ?? 0) : 0));
  const [now, setNow] = useState<{ id: string; view: FrontView | null } | null>(null);
  const asked = useRef(0);
  const put = useCallback((view: FrontView) => {
    asked.current++; // an answer that is still on its way is older
    setNow({ id: view.space_id, view });
  }, []);
  useEffect(() => {
    if (!id) return;
    const mine = ++asked.current;
    void (async () => {
      let view: FrontView | null | undefined;
      try {
        const got = await api.frontPage(id);
        view = got && (got.version || got.taken_off) ? got : null;
      } catch {
        view = undefined; // what is there stays; without anything the project shows its work view
      }
      if (mine === asked.current) setNow((old) => (view === undefined ? (old?.id === id ? old : { id, view: null }) : { id, view }));
    })();
  }, [id, rev]);
  const here = now?.id === id ? now : null;
  return { view: here?.view ?? null, waits: !!id && !here, put };
}

/** So long after a change it is asked what the page would be given now: what ends often changes in several steps. */
const SETTLE_MS = 400;
/** Coming back to the window asks at most this often. */
const AGAIN_MS = 5000;

/** Calls `onOther` when the page would be given something else than `stamp`: asked after a change of the project and when
 *  the person comes back to the window. */
export function useOther(id: string, stamp: string | undefined, onOther: () => void): void {
  const rev = useMain((s) => (s.spaceRevs[id] ?? 0) + (s.bothRevs[id] ?? 0)); // the second: its folder is another one, too
  const other = useRef(onOther), seen = useRef(rev), last = useRef(0);
  other.current = onOther;
  const look = useCallback(async () => {
    if (!stamp) return;
    last.current = Date.now();
    const now = await api.frontStamp(id).catch(() => null); // it is asked again at the next change
    if (now && now.stamp !== stamp) other.current();
  }, [id, stamp]);
  useEffect(() => {
    if (seen.current === rev) return;
    const soon = setTimeout(() => ((seen.current = rev), void look()), SETTLE_MS);
    return () => clearTimeout(soon);
  }, [rev, look]);
  useEffect(() => {
    const back = () => Date.now() - last.current > AGAIN_MS && void look();
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, [look]);
}
