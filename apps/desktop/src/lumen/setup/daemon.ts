// What the setup reads from the daemon, and the calls it makes. Settings (the engines, the keys, the tone)
// stay in the main store, so both windows see one view; this store keeps what only the setup asks: the
// cap over every project, the accounts a twin may learn from, which channels are not built yet (each
// with the daemon's own reason), and the twin this setup made. Every call may be refused: the refusal's
// words are kept and shown, never replaced.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { Connection, EngineId, EngineOption, GlobalSpend, SettingsView, TwinDetail } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { useWalk } from "./walk";

/** A refusal in the daemon's words, or the fallback when it gave none. */
export const reasonOf = (e: unknown, fallback: string): string => (e instanceof DaemonError ? e.reason : fallback);

/** 501: the route is planned; its reason says who builds it. */
export const notBuilt = (e: unknown): string | null => (api.isNotBuilt(e) ? (e as DaemonError).reason : null);

/** Channels a twin may draft in that are named before they are built (ADR 0084). */
export type PlannedKind = "slack" | "whatsapp" | "outlook";
export const PLANNED_KINDS: readonly PlannedKind[] = ["slack", "whatsapp", "outlook"];

interface SetupData {
  spend: GlobalSpend | null;
  /** Why the cap over every project could not be read; "" when it was. */
  spendProblem: string;
  connections: Connection[] | null;
  /** A channel the daemon answers 501 for, with its reason; a kind missing here was not asked yet or is built. */
  planned: Partial<Record<PlannedKind, string>>;
  twin: TwinDetail | null;
  twinProblem: string;
  loaded: boolean;
}

export const useSetupData = create<SetupData>()(() => ({
  spend: null,
  spendProblem: "",
  connections: null,
  planned: {},
  twin: null,
  twinProblem: "",
  loaded: false,
}));

/** Reads what the setup shows; each part that cannot be read says why and the rest still shows. */
export async function loadSetup(): Promise<void> {
  const main = useMain.getState();
  const reads: Promise<unknown>[] = [main.settings ? Promise.resolve() : main.loadSettings()];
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
  for (const kind of PLANNED_KINDS)
    reads.push(
      (async () => {
        try {
          await api.connectFlow(kind);
        } catch (e) {
          const why = notBuilt(e);
          if (why) useSetupData.setState((s) => ({ planned: { ...s.planned, [kind]: why } }));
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

/** The cell the daemon's own choice already stands for, so a second run starts from it. */
export function cellOfEngine(id: EngineId | undefined): Cell | null {
  const hit = (Object.entries(CELL_ENGINE) as [Cell, EngineId][]).find(([, e]) => e === id);
  return hit ? hit[0] : null;
}

/** Puts a Settings write's answer on screen for both windows. */
export function putView(view: SettingsView | undefined): void {
  if (view) useMain.getState().putSettings(view);
}
