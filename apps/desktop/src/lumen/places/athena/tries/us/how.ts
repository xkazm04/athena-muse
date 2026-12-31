// How the two of them are with each other, for every way to show it (ADR 0228): how she writes, what she calls the person,
// whether she speaks first, what they agreed on, and what she never does without a signature. What is changed is stored by
// itself.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "../../../../../lib/api";
import type { MannerCheckins, MemoryRow, SpaceRule, WritingTone } from "../../../../../lib/contract";
import { reasonOf, useMain } from "../../../../../main/store";
import { t } from "../../../../locale/t";
import { CALM, type DialKey } from "../../../../setup/tone";
import { readUs, useAthena } from "../../store";

/** A dial that is still being moved is not stored at each step of it. */
const SETTLES_MS = 450;

export function useManner() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const stored = view?.tone?.writing ?? CALM;
  const [moved, setMoved] = useState<WritingTone | null>(null);
  const [why, setWhy] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const store = useCallback(
    async (writing: WritingTone) => {
      try {
        putSettings(await api.setTone({ writing }));
        setWhy("");
      } catch (e) {
        setWhy(reasonOf(e, t("athena.act.problem")));
      }
      setMoved(null);
    },
    [putSettings],
  );
  const d = moved ?? stored;
  return {
    ready: !!view,
    d,
    why,
    /** All four at once: a ready style. */
    wear: (next: WritingTone) => {
      clearTimeout(timer.current);
      setMoved({ ...next });
      void store({ ...next });
    },
    move: (k: DialKey, to: number) => {
      if (d[k] === to) return;
      const next = { ...d, [k]: to };
      setMoved(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void store(next), SETTLES_MS);
    },
  };
}

export const FIRSTS: readonly MannerCheckins[] = ["off", "sometimes", "often"];
export function useCalls() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const kept = view?.person?.name ?? "";
  const [own, setOwn] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const name = own ?? kept;
  const store = async (run: () => ReturnType<typeof api.setPerson>) => {
    try {
      putSettings(await run());
      setWhy("");
      setOwn(null);
    } catch (e) {
      setWhy(reasonOf(e, t("athena.act.problem")));
    }
  };
  return {
    ready: !!view,
    name,
    why,
    /** Being written. */
    typing: own !== null,
    changed: name.trim() !== kept,
    write: setOwn,
    keep: () => {
      if (name.trim() !== kept) void store(() => api.setPerson({ name: name.trim() }));
    },
    first: view?.manner.checkins ?? "off",
    speak: (checkins: MannerCheckins) => void store(() => api.setManner({ checkins })),
  };
}

/** What they agreed on, the newest first. */
export function useAgreed(): { facts: ReturnType<typeof useAthena.getState>["facts"]; agreed: MemoryRow[] } {
  const facts = useAthena((s) => s.facts);
  const agreed = useMemo(() => [...(facts.data?.standing ?? [])].sort((a, b) => b.created.localeCompare(a.created)), [facts.data]);
  return { facts, agreed };
}

export const AREAS = ["web", "name", "others", "work"] as const;
export type Area = (typeof AREAS)[number];
/** Where a rule holds, by what it is about: on the web, in the person's name, with other people and apps, or in the work. */
export function areaOf({ ref = "" }: SpaceRule): Area {
  if (/^(page_|wheel_|site_|source_)/.test(ref)) return "web";
  if (ref.startsWith("twin_")) return "name";
  return /^(app_|add_app|agent_|people_|link_|project_start)/.test(ref) ? "others" : "work";
}
export interface Asks {
  covers: string;
  reason: string;
  area: Area;
}
/** What she never does without a signature. */
export function useAsks(): { rules: ReturnType<typeof useAthena.getState>["rules"]; asks: Asks[] } {
  useEffect(() => void readUs(), []);
  const rules = useAthena((s) => s.rules);
  const asks = useMemo(() => {
    const by = new Map((rules.data ?? []).filter((r) => r.source === "catalog").map((r) => [r.covers, { covers: r.covers, reason: r.reason, area: areaOf(r) }]));
    return [...by.values()].sort((a, b) => AREAS.indexOf(a.area) - AREAS.indexOf(b.area));
  }, [rules.data]);
  return { rules, asks };
}
