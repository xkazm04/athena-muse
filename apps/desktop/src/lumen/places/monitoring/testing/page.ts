// Monitoring over a mocked daemon: a life with two plans, a key and a model of its own, and the page opened on it. The
// test file itself mocks what the window reaches (testing/quiet.ts).

import { act, fireEvent, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";
import * as api from "../../../../lib/api";
import type { LedgerPage, Routine, UsageAccount, UsageAcross, UsageSetting } from "../../../../lib/contract";
import { resetMain } from "../../../../main/store";
import { openShell } from "../../../../testing/shell";
import { resetAround } from "../../../around/store";
import { across, gpt, HERE, inHours, key, local, plan, there, week } from "../../../around/testing/around";
import { herIn } from "../../../her/testing/quiet";
import { resetHome } from "../../../home/store";
import { aHome, cafe, NOW } from "../../../home/testing/homes";
import { resetNeeds } from "../../../needs/store";
import { resetShell } from "../../../shell/state";
import { resetWatch } from "../store";
import { useViews } from "../view";

const used = { ...HERE, in_use: true, model: "claude-opus-5-5" };
export const out = plan({ on: [used], room: "out", until: week().resets_at, windows: [week({ used_pct: 97 })] });
export const studio = plan({ id: "plan:claude_code:acc_studio", name: "Studio", on: [HERE], windows: [week({ used_pct: 10, unused_pct: 60 })] });
const LIFE = across([out, studio, key(), gpt(), local({ on: [there("Studio PC", { in_use: true, model: "qwen3" })] })], [there("Attic PC", { online: false })]);
const setting = (k: string, value: UsageSetting["value"], over: Partial<UsageSetting> = {}): UsageSetting => ({ key: k, label: k, kind: "number", value, ...over }) as UsageSetting;
export const SETTINGS = [setting("hold_at_pct", 95, { min: 50, max: 100, unit: "percent" }), setting("auto_switch", false), setting("notify_unused_pct", 30), setting("notify_budget_pct", 80, { min: 10, max: 100, unit: "percent" }), setting("budget_usd.anthropic", 20, { unit: "USD" })];
export const LEDGER = {
  rows: [{ id: 1, ts: inHours(-2), surface: "chat", space_id: cafe.id, engine: "claude_code", model: "m", cost_estimated: true, latency_ms: 1, ok: true }],
  totals: { calls: 1 },
  months: [{ month: "2026-12", calls: 1, cost_usd: 0, cost_estimated: true, plan_calls: 1, plan_usd: 1.25 }],
} as unknown as LedgerPage;
export const routine = (id: string, name: string, can_wait = false) => ({ id, name, can_wait, space_id: cafe.id, state: "on" }) as unknown as Routine;
export const ACCOUNTS = [
  { id: "acc_default", label: "Default", active: true },
  { id: "acc_studio", label: "Studio", active: false },
] as UsageAccount[];

export async function monitoring(ways: UsageAcross = LIFE) {
  vi.mocked(api.usageAcross).mockResolvedValue(ways);
  await openShell("#monitoring", { spaces: [cafe] });
  await waitFor(() => expect(document.querySelector('[data-page="monitoring"][aria-busy="false"]')).not.toBeNull());
}
export const page = () => document.querySelector<HTMLElement>('[data-page="monitoring"]')!;
export const door = (name: string) => page().querySelector<HTMLElement>(`[data-door="${name}"]`)!;
export const click = (el: Element) => act(async () => void fireEvent.click(el));
/** To Home, and back to a page that is made anew. */
export async function again(): Promise<void> {
  await act(async () => void (window.location.hash = "#home"));
  await waitFor(() => expect(page()).toBeNull());
  await act(async () => void (window.location.hash = "#monitoring"));
  await waitFor(() => expect(page()).not.toBeNull());
}
export const WAY = "way:plan:claude_code:acc_default";

/** Everything as at the start of the window, and a daemon that answers. */
export function begin(): void {
  localStorage.clear();
  document.documentElement.setAttribute("data-motion", "calm");
  Object.assign(window, { innerWidth: 1440, innerHeight: 900 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  resetShell();
  resetNeeds();
  resetMain();
  resetAround();
  resetWatch();
  resetHome();
  useViews.setState({ stack: [] });
  herIn("home");
  vi.mocked(api.home).mockResolvedValue(aHome());
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.spaces).mockResolvedValue([cafe]);
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue(SETTINGS);
  vi.mocked(api.usageAccounts).mockResolvedValue(ACCOUNTS);
  vi.mocked(api.globalSpend).mockResolvedValue({} as never);
  vi.mocked(api.ledger).mockResolvedValue(LEDGER);
  vi.mocked(api.everyRoutine).mockResolvedValue([routine("rt_1", "Letters"), routine("twin:x", "A twin")]);
  vi.mocked(api.usageHistory).mockResolvedValue({ source: "", window: "", readings: [] } as never);
  vi.mocked(api.refreshUsage).mockResolvedValue(undefined as never);
}
