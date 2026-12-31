// What the work view reads: the roadmap (and the person's changes to it), the agent runs, and what is left
// of the plans. Nothing is computed here; a change shows at once when it only rearranges what is on
// screen, and is taken back when the daemon refuses it.

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { AgentRun, ElsewhereRun, NightReport, Roadmap, RoadmapBody, Tonight, UsagePlan, UsageSetting, Versions } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { useRead, type Load } from "../places/load";

export interface RoadmapHandle {
  load: Load<Roadmap>;
  /** Why the last change was not saved; "" when it was. */
  refusal: string;
  saving: boolean;
  /** `now` shows the change before the daemon answers (a new order, a goal's status). */
  save: (body: RoadmapBody, now?: boolean) => Promise<boolean>;
  reload: () => void;
}

/** What tells one state of a project from the next: its own time, and each word of a change since. */
const useChange = (id: string, updated: string): string => `${updated} ${useMain((s) => s.spaceRevs[id] ?? 0)}`;

/** The roadmap of `id`, read again whenever the project changes (a run moved a goal). */
export function useRoadmap(id: string, updated: string): RoadmapHandle {
  const change = useChange(id, updated);
  const [load, setLoad] = useState<Load<Roadmap>>({ state: "reading" });
  const [refusal, setRefusal] = useState("");
  const [saving, setSaving] = useState(false);
  const turn = useRef(0);
  const reload = useCallback(() => {
    const n = ++turn.current;
    api.roadmap(id).then(
      (data) => {
        if (n === turn.current) setLoad({ state: "ready", data });
      },
      (e: unknown) => {
        if (n !== turn.current) return;
        const reason = reasonOf(e, t("openwork.roadmap.problem"));
        setLoad((l) => (l.state === "ready" ? l : { state: "problem", reason }));
      },
    );
  }, [id]);
  useEffect(reload, [reload, change]);
  const save = useCallback(
    async (body: RoadmapBody, now = false) => {
      setRefusal("");
      setSaving(true);
      const n = ++turn.current;
      if (now) setLoad((l) => (l.state === "ready" ? { state: "ready", data: { ...l.data, ...body, second_reader: body.second_reader === undefined ? l.data.second_reader : (body.second_reader ?? undefined) } } : l));
      try {
        const data = await api.changeRoadmap(id, body);
        if (n === turn.current) setLoad({ state: "ready", data });
        return true;
      } catch (e) {
        setRefusal(reasonOf(e, t("openwork.roadmap.problem")));
        reload(); // what she holds, not what was tried
        return false;
      } finally {
        setSaving(false);
      }
    },
    [id, reload],
  );
  return { load, refusal, saving, save, reload };
}

/** How often a run under way is looked at again. */
const RUNNING_EVERY_MS = 5000;

/** Something of the run is still to come: its end, its merge, or the card its signature needs, which is filed
 *  a moment after the run says it waits for one. */
const underWay = (run: AgentRun): boolean => run.status === "running" || !!run.merging || (run.status === "review" && !run.card);

export interface Runs {
  /** False while this version of the daemon cannot run agents (501). */
  built: boolean;
  runs: AgentRun[];
  /** Those another computer of the person made in this project, newest first: to read, never to act on. */
  elsewhere: ElsewhereRun[];
  /** What the night host would start, by its own rule; omitted with no folder or roadmap. */
  tonight?: Tonight;
  lastNight?: NightReport;
}

export function useRuns(id: string, updated: string): [Load<Runs>, () => void] {
  const [load, reload] = useRead<Runs>(
    () =>
      api.agentRuns(id).then(
        (r) => ({ built: true, runs: [...r.runs].sort((a, b) => b.started.localeCompare(a.started)), elsewhere: r.elsewhere ?? [], tonight: r.tonight, lastNight: r.last_night }),
        (e: unknown) => {
          if (api.isNotBuilt(e)) return { built: false, runs: [], elsewhere: [] };
          throw e;
        },
      ),
    `runs:${id}`,
    t("openwork.runs.problem"),
  );
  // the project changed: read again, keeping what is on screen until the answer
  const change = useChange(id, updated);
  const seen = useRef(change);
  useEffect(() => {
    if (seen.current === change) return;
    seen.current = change;
    reload();
  }, [change, reload]);
  useEffect(() => {
    if (load.state !== "ready" || !load.data.runs.some(underWay)) return;
    const timer = setTimeout(reload, RUNNING_EVERY_MS);
    return () => clearTimeout(timer);
  }, [load, reload]);
  return [load, reload];
}

/** One read for all who ask at once: the sheet's rows and its offers. */
const asking = new Map<string, Promise<Versions>>();
function askVersions(id: string): Promise<Versions> {
  const under = asking.get(id);
  if (under) return under;
  const asked = api.versions(id).finally(() => asking.delete(id));
  asking.set(id, asked);
  return asked;
}

/** The versions of a project's folder, read again whenever the project changes; `on` false reads nothing. */
export function useVersions(id: string, updated = "", on = true): [Load<Versions>, () => void] {
  const change = useChange(id, updated);
  const [load, reload] = useRead<Versions>(() => askVersions(id), `versions:${id}`, t("openwork.versions.problem"), on);
  const seen = useRef(change);
  useEffect(() => {
    if (seen.current === change) return;
    seen.current = change;
    reload();
  }, [change, reload]);
  return [load, reload];
}

export interface Plans {
  plans: UsagePlan[];
  settings: UsageSetting[];
}

export function usePlans(): [Load<Plans>, () => void] {
  const [load, reload] = useRead<Plans>(
    () => Promise.all([api.usage(), api.usageSettings()]).then(([view, settings]) => ({ plans: view.plans.filter((p) => p.watched), settings })),
    "plans",
    t("openwork.plans.problem"),
  );
  return [load, reload];
}

/** A setting's number; undefined while the settings are not read. */
export function numberOf(settings: readonly UsageSetting[] | undefined, key: string): number | undefined {
  const found = settings?.find((s) => s.key === key);
  const value = found?.value ?? found?.default;
  return typeof value === "number" ? value : undefined;
}

/** A setting's number, or `fallback` while the settings are not read. */
export function setting(settings: readonly UsageSetting[] | undefined, key: string, fallback: number): number {
  return numberOf(settings, key) ?? fallback;
}

export function choice(settings: readonly UsageSetting[] | undefined, key: string, fallback: string): string {
  const found = settings?.find((s) => s.key === key);
  const value = found?.value ?? found?.default;
  return typeof value === "string" ? value : fallback;
}
