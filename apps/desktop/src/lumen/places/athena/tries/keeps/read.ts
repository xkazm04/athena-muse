// All she keeps, read once for whichever way it is shown: page after page of what there is, and again when a memory
// changes. It is one reading of `GET /spaces/core/memory`, with every project's or with her own.

import { type RefObject, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { create } from "zustand";
import * as api from "../../../../../lib/api";
import { CORE, type MemoryRow } from "../../../../../lib/contract";
import { reasonOf, useMain } from "../../../../../main/store";
import { t } from "../../../../locale/t";
import { useRows } from "../../facts";
import { useSaid } from "../../kit";
import { keep, MEMORY_PAGE, type Part } from "../../store";
import { hasWords } from "./model";

/** So many are shown at most; what is older is found by its words all the same. */
export const MOST = 4000;

export interface Everything {
  rows: MemoryRow[];
  /** How many there are, also past `MOST`. */
  total: number;
}
type Which = "projects" | "you";
const NONE: Record<Which, Part<Everything>> = { projects: { data: null, problem: "" }, you: { data: null, problem: "" } };
const useAll = create<Record<Which, Part<Everything>>>()(() => NONE);
/** For the tests: nothing was read yet. */
export const resetEverything = (): void => useAll.setState(NONE, true);

const asked: Record<Which, number> = { projects: 0, you: 0 };
async function readAll(which: Which): Promise<void> {
  const mine = ++asked[which];
  const everywhere = which === "projects";
  try {
    let page = await api.memory(CORE, "fact", MEMORY_PAGE, { everywhere });
    const rows = [...page.rows];
    while (page.rows.length && rows.length < Math.min(MOST, page.total)) {
      page = await api.memory(CORE, "fact", MEMORY_PAGE, { everywhere, before: rows[rows.length - 1]!.id });
      rows.push(...page.rows);
    }
    if (asked[which] !== mine) return;
    // with the projects' come core's own, which are shown with the person
    const now = everywhere ? rows.filter((r) => r.space_id !== CORE) : rows;
    const data = keep(useAll.getState()[which].data, { rows: now, total: page.total - (rows.length - now.length) });
    useAll.setState({ [which]: { data, problem: "" } });
  } catch (e) {
    if (asked[which] === mine) useAll.setState((s) => ({ [which]: { ...s[which], problem: reasonOf(e, t("athena.problem")) } }));
  }
}

export function useEverything(which: Which): Part<Everything> & { again: () => void } {
  const part = useAll((s) => s[which]);
  const rev = useMain((s) => s.memoryRev);
  const turn = useMain((s) => s.turnDone.n);
  const changed = useSaid((s) => s.changed);
  useEffect(() => void readAll(which), [which, rev, turn, changed]);
  return { ...part, again: () => void readAll(which) };
}

/** The ones that hold these words: by their line at once, and by every word of them once the daemon answered. */
export function useHolding(facts: readonly MemoryRow[], words: string): readonly MemoryRow[] {
  const found = useRows(CORE, "fact", words, { on: words !== "", everywhere: true, step: MEMORY_PAGE });
  return useMemo(() => {
    if (!words) return facts;
    const ids = new Set(found.data?.rows.map((r) => r.id));
    return facts.filter((f) => ids.has(f.id) || hasWords(f, words));
  }, [facts, words, found.data]);
}

/** How large a part of the page is, in its own pixels. */
export function useBox(ref: RefObject<HTMLElement>, first: { w: number; h: number }): { w: number; h: number } {
  const [box, setBox] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => setBox((had) => (had.w === el.clientWidth && had.h === el.clientHeight ? had : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return box;
}
