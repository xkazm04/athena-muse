// The shared bar's promises on live data: what waits, receipts a page at a time, the rules before they
// bite, and a source forgotten only on a hold.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Receipt, RecordItem } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { resetShell, useLayers, useSheet } from "../shell/state";
import { Receipts, Rules, Sources, Waiting } from "./promises";

vi.mock("../../lib/api");

const rec = (id: string, kind: RecordItem["kind"], origin?: RecordItem["origin"]): RecordItem => ({
  id,
  space_id: "spc_a",
  kind,
  key: id,
  rev: 1,
  body: { title: id },
  by: "athena",
  created: "2026-12-20T09:00:00Z",
  origin,
});

const receipt = (id: string, outcome: Receipt["outcome"], summary: string): Receipt => ({
  id,
  version: 1,
  space_id: "spc_a",
  at: "2026-12-20T09:00:00Z",
  actor: "athena",
  action: "record_put",
  target: "track",
  summary,
  key: id,
  outcome,
});

beforeEach(() => {
  resetShell();
  resetMain();
  document.documentElement.setAttribute("data-motion", "calm");
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.documentElement.removeAttribute("data-motion");
});

describe("the shared bar's promises", () => {
  it("lists what waits on the person, and opens a card on the sheet", async () => {
    vi.mocked(api.pending).mockResolvedValue({
      space_id: "spc_a",
      items: [
        { kind: "card", ref: "card_1", line: "Send the agreement to Mara", since: "2026-12-20T09:00:00Z" },
        { kind: "routine_failing", ref: "rtn_1", line: "The inbox check failed twice" },
      ],
      counts: { total: 2, cards: 1, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 1 },
      at: "2026-12-21T09:00:00Z",
    });
    render(<Waiting spaceId="spc_a" />);
    const list = await screen.findByRole("region", { name: "Waiting" });
    expect(within(list).getByText("2 things wait")).toBeTruthy();
    expect(within(list).getByText(/A routine failing/)).toBeTruthy();
    act(() => void fireEvent.click(within(list).getByRole("button", { name: /Send the agreement to Mara/ })));
    expect(useSheet.getState()).toMatchObject({ open: true, at: "card_1" });
  });

  it("a blocked routine says where to end it, and a told line is in no count", async () => {
    vi.mocked(api.pending).mockResolvedValue({
      space_id: "spc_a",
      items: [
        { kind: "routine_blocked", ref: "rtn_1", line: "The inbox is waiting: sign in again.", reason: "signed_out" },
        { kind: "routine_blocked", ref: "rtn_2", line: "Offers are waiting: no engine.", reason: "no_engine" },
        { kind: "routine_blocked", ref: "rtn_3", line: "Numbers are held: the budget.", reason: "budget_reached" },
        { kind: "routine_blocked", ref: "rtn_4", line: "Watch is waiting: her browser is closed.", reason: "no_browser" },
      ],
      counts: { total: 4, cards: 0, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 4 },
      at: "2026-12-21T09:00:00Z",
    });
    render(<Waiting spaceId="spc_a" />);
    const list = await screen.findByRole("region", { name: "Waiting" });
    expect(within(list).queryByRole("button", { name: /her browser is closed/ })).toBeNull();
    const go = (name: RegExp) => act(() => void fireEvent.click(within(list).getByRole("button", { name })));
    go(/no engine.*Choose an engine/);
    expect(useMain.getState().route).toEqual({ view: "settings", item: "engine" });
    go(/the budget.*See what was spent/);
    expect(useMain.getState().route).toEqual({ view: "settings", item: "costs" });
    go(/sign in again\..*Sign in again/);
    expect(useMain.getState().route).toEqual({ view: "project", id: "spc_a" });
    await waitFor(() => expect(useLayers.getState().focused).toBe("sites"));
  });

  it("says nothing waits when a missed run is all there is to tell", async () => {
    vi.mocked(api.pending).mockResolvedValue({
      space_id: "spc_a",
      items: [{ kind: "routine_missed", ref: "rtn_1", line: "Watch missed 2 runs while Athena was asleep." }],
      counts: { total: 0, cards: 0, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 },
      at: "2026-12-21T09:00:00Z",
    });
    render(<Waiting spaceId="spc_a" />);
    const list = await screen.findByRole("region", { name: "Waiting" });
    expect(within(list).getByText("Nothing waits on you here.")).toBeTruthy();
    expect(within(list).getByText("Watch missed 2 runs while Athena was asleep.")).toBeTruthy();
  });

  it("shows every rule with where it comes from", async () => {
    vi.mocked(api.spaceRules).mockResolvedValue({
      space_id: "spc_a",
      rules: [{ source: "phase", covers: "every action", rule: "Delivered: everything still reads and runs", reason: "The project was delivered." }],
    });
    render(<Rules spaceId="spc_a" />);
    expect(await screen.findByText("Delivered: everything still reads and runs")).toBeTruthy();
    expect(screen.getByText(/The project's phase · every action/)).toBeTruthy();
  });

  it("reads receipts newest first, a page at a time, and says a failure plainly", async () => {
    vi.mocked(api.spaceReceipts)
      .mockResolvedValueOnce({ receipts: [receipt("rcp_2", "failed", "Could not send to Mara")], next: "rcp_2" })
      .mockResolvedValueOnce({ receipts: [receipt("rcp_1", "ok", "Kept Night drive")] });
    render(<Receipts spaceId="spc_a" />);
    expect(await screen.findByText("Could not send to Mara")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Older receipts" })));
    expect(api.spaceReceipts).toHaveBeenLastCalledWith("spc_a", { limit: 30, before: "rcp_2" });
    expect(await screen.findByText("Kept Night drive")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Older receipts" })).toBeNull();
  });

  it("groups the records by source, and forgets one only on a hold", async () => {
    const site = { kind: "site" as const, ref: "https://youtube.example/@mara" };
    vi.mocked(api.spaceRecords).mockResolvedValue([rec("r1", "track", site), rec("r2", "track", site), rec("r3", "creator", site), rec("r4", "track")]);
    vi.mocked(api.forgetSource).mockResolvedValue({ revisions: 3, dropped: ["b1"], version: 4 });
    vi.mocked(api.spaceReport).mockResolvedValue(undefined as never);
    render(<Sources spaceId="spc_a" closed={false} />);
    const list = await screen.findByRole("region", { name: "Sources" });
    expect(within(list).getByText("the site @mara")).toBeTruthy();
    expect(within(list).getByText("2 tracks · 1 creator")).toBeTruthy();
    const hold = within(list).getByRole("button", { name: "Hold to forget" });
    act(() => void fireEvent.click(hold));
    expect(api.forgetSource).not.toHaveBeenCalled();
    act(() => void fireEvent.pointerDown(hold));
    await waitFor(() => expect(api.forgetSource).toHaveBeenCalledWith("spc_a", site));
    expect((await screen.findByRole("status")).textContent).toBe("Forgot the site @mara: 3 revisions, 1 parts taken off the report.");
  });
});

describe("an open drawer follows signing", () => {
  const card = { id: "card_1", space_id: "spc_a", action: "add_app" as const, label: "Add", args: {}, state: "approved" as const, created: "2026-12-21T10:00:00Z" };
  const resolved = () => act(async () => useMain.getState().handleEvent({ type: "card_resolved", card }));
  const waits = (lines: string[]) => ({
    space_id: "spc_a",
    items: lines.map((line, i) => ({ kind: "card" as const, ref: `card_${i}`, line })),
    counts: { total: lines.length, cards: lines.length, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 },
    at: "2026-12-21T09:00:00Z",
  });

  it("reads what waits again, once, without emptying the drawer meanwhile", async () => {
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.spaces).mockResolvedValue([]);
    vi.mocked(api.pending).mockResolvedValueOnce(waits(["Send it to Mara", "Add the app"]));
    render(<Waiting spaceId="spc_a" />);
    const list = await screen.findByRole("region", { name: "Waiting" });
    let answer!: (v: ReturnType<typeof waits>) => void;
    vi.mocked(api.pending).mockReturnValueOnce(new Promise((r) => (answer = r)));
    await resolved();
    // the same list stands until the new one is here, so the drawer keeps its place
    expect(screen.getByRole("region", { name: "Waiting" })).toBe(list);
    await act(async () => answer(waits(["Add the app"])));
    expect(screen.getByRole("region", { name: "Waiting" })).toBe(list);
    expect(within(list).queryByText("Send it to Mara")).toBeNull();
    expect(api.pending).toHaveBeenCalledTimes(2);
  });

  it("adds the new receipt and keeps the older pages already read", async () => {
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.spaces).mockResolvedValue([]);
    vi.mocked(api.spaceReceipts)
      .mockResolvedValueOnce({ receipts: [receipt("rcp_2", "ok", "Second")], next: "rcp_2" })
      .mockResolvedValueOnce({ receipts: [receipt("rcp_1", "ok", "First")] })
      .mockResolvedValueOnce({ receipts: [receipt("rcp_3", "ok", "Third"), receipt("rcp_2", "ok", "Second")], next: "rcp_2" });
    render(<Receipts spaceId="spc_a" />);
    await screen.findByText("Second");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /older/i })));
    await screen.findByText("First");
    await resolved();
    await screen.findByText("Third");
    expect(screen.getByRole("region").textContent).toMatch(/Third.*Second.*First/);
    expect(screen.queryByRole("button", { name: /older/i })).toBeNull();
  });
});
