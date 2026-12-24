// What the setup reads from the daemon, and the calls it makes. Settings (the engines, the keys, the tone)
// stay in the main store, so both windows see one view; this store keeps what only the setup asks: the
// cap over every project, the accounts a twin may learn from (`GET /connectors`), and the twin this setup
// made. Every call may be refused: the refusal's words are kept and shown, never replaced.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { Connection, EngineId, EngineOption, GlobalSpend, SettingsView, TwinDetail } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { refusal } from "../locale/said";
import { useMain } from "../../main/store";
import { useWalk } from "./walk";

/** A refusal in the daemon's words, or the fallback when it gave none. */
export const reasonOf = (e: unknown, fallback: string): string => (e instanceof DaemonError ? refusal(e, e.reason) : fallback);

/** 501: the route is planned; its reason says who builds it. */
export const notBuilt = (e: unknown): string | null => (api.isNotBuilt(e) ? refusal(e, (e as DaemonError).reason) : null);

interface SetupData {
  spend: GlobalSpend | null;
  /** Why the cap over every project could not be read; "" when it was. */
  spendProblem: string;
  connections: Connection[] | null;
  twin: TwinDetail | null;
  twinProblem: string;
  loaded: boolean;
}

export const useSetupData = create<SetupData>()(() => ({
  spend: null,
  spendProblem: "",
  connections: null,
  twin: null,
  twinProblem: "",
  loaded: false,
}));

/** Reads what the setup shows, afresh each time it opens: another page may have changed it since. Each part
 *  that cannot be read says why and the rest still shows. */
export async function loadSetup(): Promise<void> {
  useSetupData.setState({ loaded: false });
  const reads: Promise<unknown>[] = [useMain.getState().loadSettings()];
  reads.push(
    (async () => {
      try {
        const spend = await api.globalSpend();
        useSetupData.setState({ spend: spend ?? null, spendProblem: "" });
      } catch (e) {
        useSetupData.setState({ spend: null, spendProblem: notBuilt(e) ?? reasonOf(e, "") });
      }
    })(),
  );
  reads.push(
    (async () => {
      try {
        const connections = await api.connections();
        useSetupData.setState({ connections: Array.isArray(connections) ? connections : [] });
      } catch {
        useSetupData.setState({ connections: [] });
      }
    })(),
  );
  const twinId = useWalk.getState().walk.twinId;
  if (twinId) reads.push(readTwin(twinId));
  await Promise.all(reads);
  useSetupData.setState({ loaded: true });
}

export async function readTwin(id: string): Promise<TwinDetail | null> {
  try {
    const twin = await api.twin(id);
    useSetupData.setState({ twin: twin ?? null, twinProblem: "" });
    return twin ?? null;
  } catch (e) {
    // the twin's project was erased: the twin phase starts afresh
    if (e instanceof DaemonError && e.error === "unknown_ref" && useWalk.getState().walk.twinId === id) {
      useWalk.getState().reset("twin");
      useWalk.getState().set((w) => {
        delete w.twinId;
      });
      useSetupData.setState({ twin: null, twinProblem: "" });
      return null;
    }
    useSetupData.setState({ twin: null, twinProblem: reasonOf(e, "") });
    return null;
  }
}

// ---------- the engines ----------

/** The matrix: who (a provider) by how (a plan you sign in with, or a key you pay per use). */
export type Provider = "anthropic" | "openai";
export type Access = "plan" | "key";
export type Cell = `${Provider}:${Access}`;

export const CELL_ENGINE: Record<Cell, EngineId> = {
  "anthropic:plan": "claude_code",
  "anthropic:key": "claude_api",
  "openai:plan": "codex",
  "openai:key": "openai_api",
};

export const cellOf = (v: unknown): Cell | null => (typeof v === "string" && v in CELL_ENGINE ? (v as Cell) : null);
export const providerOf = (c: Cell): Provider => c.split(":")[0] as Provider;
export const accessOf = (c: Cell): Access => c.split(":")[1] as Access;

export function engineOption(view: SettingsView | null, id: EngineId): EngineOption | null {
  return view?.engines?.find((o) => o.id === id) ?? null;
}

/** Why a cell cannot be chosen at all here (planned, or refused by local-only), in the daemon's words. */
export function cellClosed(view: SettingsView | null, cell: Cell): string | null {
  const o = engineOption(view, CELL_ENGINE[cell]);
  if (!o) return null;
  if (o.readiness === "planned" || o.readiness === "refused") return o.reason ?? o.readiness;
  return null;
}

/** The engine Athena would run her next turn on, as the daemon answers it; null while it is not read, while it
 *  cannot run, and while nothing but the simulated engine stands in for a choice nobody made. */
export function engineInForce(view: SettingsView | null): EngineId | null {
  if (!view || view.blocked) return null;
  if (view.engine === "scripted" && view.source === "default") return null;
  return engineOption(view, view.engine)?.sign_in === "signed_out" ? null : view.engine;
}

/** The cell the daemon's own choice already stands for, so a second run starts from it. */
export function cellOfEngine(id: EngineId | undefined): Cell | null {
  const hit = (Object.entries(CELL_ENGINE) as [Cell, EngineId][]).find(([, e]) => e === id);
  return hit ? hit[0] : null;
}

/** Puts a Settings write's answer on screen for both windows. */
export function putView(view: SettingsView | undefined): void {
  if (view) useMain.getState().putSettings(view);
}
