// What a twin's pages read from the daemon: which project has which (`GET /twins`), one twin whole (`GET
// /twins/{id}`), a mission, how a twin sounds, and the accounts `GET /connectors` lists. Each read keeps
// its own state (reading, read, refused with the daemon's words), so a panel can say which it is. A setup
// change answers the whole twin, which replaces the one kept. Events the daemon publishes (a twin
// changed, a card filed or decided, a project changed) read again what is on screen, folded into one read.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { AppEvent, Connection, Mission, TwinDetail, TwinPage, TwinPreview } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";

export type Load = "idle" | "loading" | "ready" | "error";

export interface Read<T> {
  value: T | null;
  load: Load;
  /** The daemon's words when it was refused or could not be reached. */
  problem: string;
}

const none = <T>(): Read<T> => ({ value: null, load: "idle", problem: "" });

interface TwinsData {
  page: Read<TwinPage>;
  twins: Record<string, Read<TwinDetail>>;
  missions: Record<string, Read<Mission>>;
  previews: Record<string, Read<TwinPreview>>;
  connections: Read<Connection[]>;
}

export const useTwinsData = create<TwinsData>()(() => ({ page: none(), twins: {}, missions: {}, previews: {}, connections: none() }));

/** Tests start clean. */
export function resetTwinsData(): void {
  useTwinsData.setState({ page: none(), twins: {}, missions: {}, previews: {}, connections: none() });
}

/** The id of a project's twin among what was read. One that was only just made is kept whole before it is in the list. */
export const idIn = (s: TwinsData, space: string): string | undefined =>
  Object.values(s.twins).find((r) => r.value?.space_id === space)?.value?.id ?? s.page.value?.twins.find((x) => x.space_id === space)?.id;

const unreachable = () => t("twins.problem.unreachable");

/** One read into one slot: reading keeps what was there, so a refresh never blanks a panel. */
async function readInto<T>(get: () => Read<T> | undefined, put: (r: Read<T>) => void, call: () => Promise<T | undefined>): Promise<T | null> {
  const was = get() ?? none<T>();
  put({ ...was, load: was.value ? was.load : "loading", problem: "" });
  try {
    const value = (await call()) ?? null;
    put({ value, load: "ready", problem: "" });
    return value;
  } catch (e) {
    put({ value: was.value, load: "error", problem: reasonOf(e, unreachable()) });
    return null;
  }
}

export const loadPage = () =>
  readInto(
    () => useTwinsData.getState().page,
    (page) => useTwinsData.setState({ page }),
    () => api.twins(),
  );

export const loadTwin = (id: string) =>
  readInto(
    () => useTwinsData.getState().twins[id],
    (r) => useTwinsData.setState((s) => ({ twins: { ...s.twins, [id]: r } })),
    () => api.twin(id),
  );

export const loadMission = (twinId: string, mid: string) =>
  readInto(
    () => useTwinsData.getState().missions[mid],
    (r) => useTwinsData.setState((s) => ({ missions: { ...s.missions, [mid]: r } })),
    () => api.mission(twinId, mid),
  );

export const loadPreview = (id: string) =>
  readInto(
    () => useTwinsData.getState().previews[id],
    (r) => useTwinsData.setState((s) => ({ previews: { ...s.previews, [id]: r } })),
    () => api.twinPreview(id),
  );

export const loadConnections = () =>
  readInto(
    () => useTwinsData.getState().connections,
    (connections) => useTwinsData.setState({ connections }),
    async () => {
      const list = await api.connections();
      return Array.isArray(list) ? list : [];
    },
  );

/** A setup change answered the whole twin: it replaces the one kept. */
export function keepTwin(twin: TwinDetail | undefined | null): void {
  if (!twin?.id) return;
  useTwinsData.setState((s) => ({ twins: { ...s.twins, [twin.id]: { value: twin, load: "ready", problem: "" } } }));
}

/** Runs one change and keeps the twin it answers; the daemon's words when refused, else "". */
export async function change(run: () => Promise<TwinDetail | undefined>): Promise<string> {
  try {
    keepTwin(await run());
    return "";
  } catch (e) {
    return reasonOf(e, unreachable());
  }
}

/** Everything on screen read again, once: the page, the twins, the missions and the accounts kept. */
export async function refreshShown(): Promise<void> {
  const s = useTwinsData.getState();
  const reads: Promise<unknown>[] = [];
  if (s.page.load !== "idle") reads.push(loadPage());
  for (const id of Object.keys(s.twins)) reads.push(loadTwin(id));
  for (const [mid, r] of Object.entries(s.missions)) if (r.value) reads.push(loadMission(r.value.twin_id, mid));
  if (s.connections.load !== "idle") reads.push(loadConnections());
  await Promise.all(reads);
}

/** What the daemon publishes that changes a twin's page: the twin itself, a draft's card filed or
 *  decided, a project changed (a mission was worked by the poller or a signature), or missed events. */
const CHANGES: ReadonlySet<AppEvent["type"]> = new Set<AppEvent["type"]>(["twin_changed", "card_filed", "card_resolved", "space_changed", "resync"]);
const FOLD_MS = 400;
let timer: ReturnType<typeof setTimeout> | null = null;

export function onTwinsEvent(e: AppEvent): void {
  if (!CHANGES.has(e.type)) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void refreshShown();
  }, FOLD_MS);
}
