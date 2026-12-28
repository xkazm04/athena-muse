// The monthly cap and the ledger, as Monitoring takes them over: drawn by themselves, over a mocked daemon.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { GlobalSpend, LedgerPage, LedgerRow } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { resetMain } from "../../main/store";
import { useCostsItem, useLedger } from "./costs";
import { useSpend, useSpendItem } from "./spend";

vi.mock("../../lib/api");

const spend: GlobalSpend = { month: "2026-12", spent_usd: 3.2, held_usd: 0, cost_estimated: true, month_usd: 10, metered: ["claude_api"], unmetered: [{ engine: "claude_code", why: "A plan is not billed per call." }] };
const ledger: LedgerPage = {
  rows: [{ id: 1, ts: "2026-12-20T10:00:00Z", surface: "turn", space_id: "spc_1", engine: "claude_api", model: "claude-haiku", input_tokens: 1200, output_tokens: 300, cost_usd: 0.004, cost_estimated: true, latency_ms: 812, ok: true }],
  totals: { calls: 1, cost_usd: 0.004, cost_estimated: true },
  months: [{ month: new Date().toISOString().slice(0, 7), calls: 1, cost_usd: 0.004, cost_estimated: true }],
};

const ITEM = { spend: useSpendItem, costs: useCostsItem };
function Drawn({ item }: { item: keyof typeof ITEM }) {
  const def = ITEM[item]();
  return (
    <>
      <output>{def.word}</output>
      {def.problem ? <p role="alert">{def.problem}</p> : null}
      {def.problem ? <button onClick={def.retry}>Try again</button> : null}
      {def.detail?.()}
    </>
  );
}
const show = (item: keyof typeof ITEM) => act(async () => void render(<Drawn item={item} />));

beforeEach(() => {
  resetMain();
  for (const s of [useSpend, useLedger]) s.getState().reset();
  vi.mocked(api.globalSpend).mockResolvedValue(spend);
  vi.mocked(api.ledger).mockResolvedValue(ledger);
  vi.mocked(api.usageSettings).mockResolvedValue([{ key: "notify_budget_pct", label: "", kind: "number", value: 80 }]);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("the monthly cap", () => {
  it("sets the monthly cap and shows a refusal beside it", async () => {
    vi.mocked(api.setGlobalSpend).mockResolvedValueOnce({ ...spend, month_usd: 20 }).mockRejectedValueOnce(new DaemonError(400, "bad_request", "The cap must be more than nothing."));
    await show("spend");
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /\$20/ })));
    expect(api.setGlobalSpend).toHaveBeenCalledWith(20);
    expect(useSpend.getState().value?.month_usd).toBe(20);
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /No cap/ })));
    expect(screen.getByText(/The cap must be more than nothing\./)).toBeTruthy();
  });

  it("reads as near the cap from the share the person set for budgets", async () => {
    vi.mocked(api.usageSettings).mockResolvedValue([{ key: "notify_budget_pct", label: "", kind: "number", value: 30 }]);
    await show("spend");
    expect(document.querySelector("output")!.textContent).toBe("Near the cap");
  });

  it("says why a read failed, and reads again", async () => {
    vi.mocked(api.globalSpend).mockRejectedValueOnce(new DaemonError(503, "engine_unavailable", "The ledger could not be read."));
    await show("spend");
    expect(screen.getByRole("alert").textContent).toContain("The ledger could not be read.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the ledger", () => {
  it("shows the ledger by month and call, estimates marked", async () => {
    await show("costs");
    expect(screen.getAllByText("$0.004 est.").length).toBeGreaterThan(0);
    expect(screen.getByText("1,200 / 300")).toBeTruthy();
    expect(screen.getByText("812 ms")).toBeTruthy();
  });

  it("marks a call that failed, and not one the person's next step overtook", async () => {
    const row: LedgerRow = { id: 1, ts: "2026-12-26T02:51:43Z", surface: "design", space_id: "", engine: "claude_code", model: "sonnet", cost_estimated: true, latency_ms: 18000, ok: false };
    const overtaken = { ...row, error: "Your next step made this unnecessary.", error_code: { code: "lab.overtaken", values: {} } };
    vi.mocked(api.ledger).mockResolvedValue({ rows: [overtaken, { ...row, id: 2, error: "It timed out." }], totals: { calls: 2, cost_usd: 0, cost_estimated: false }, months: [] });
    await show("costs");
    expect(screen.getByText("It timed out.").closest("tr")!.hasAttribute("data-failed")).toBe(true);
    expect(screen.getByText("Your next step made this unnecessary.").closest("tr")!.hasAttribute("data-failed")).toBe(false);
  });

  it("says of a month on a plan that nothing was billed, with the plan use apart", async () => {
    const month = new Date().toISOString().slice(0, 7);
    const planned = { calls: 3, cost_usd: 0, cost_estimated: false, unpriced: 0, plan_calls: 3, plan_usd: 1.25 };
    vi.mocked(api.ledger).mockResolvedValue({ rows: [], totals: planned, months: [{ month, ...planned }] });
    await show("costs");
    expect(screen.getAllByText("Nothing billed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("plan use worth $1.25 at list prices").length).toBeGreaterThan(0);
    expect(screen.getByText("Every project, 3 calls so far: Nothing billed, plan use worth $1.25 at list prices.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("$0.00");
  });
});
