// Her book as a Lumen place (ADR 0024, ADR 0099), over a mocked daemon: a page opened whole (what was asked,
// each step she took, her answer, how long it took and its cost, est.), a stopped or unanswered page, what
// waits in the book's project and what was decided there, what it cost month by month and call by call,
// `#athena/<page>` opening a page, the costs, the signing sheet or the report, whose conversation it reads,
// an ask going to that project, a refused read with a retry, and the pages read again when a turn ends.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, Card, EngineStatus, LedgerPage, SpaceSummary, Turn } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell, useLayers, useSheet } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { usd } from "./load";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

// --- fixtures (invented) ---

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };

const space = (over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id: "spc_a",
  name: "Taxes",
  brief: "File the year's return",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-10T10:00:00Z",
  counts: { episodes: 2, facts: 3 },
  ...over,
});
const A = space();
const B = space({ id: "spc_b", name: "Garden", brief: "", hue: 120, updated: "2026-12-20T10:00:00Z" });

const turn = (id: string, role: Turn["role"], text: string, created: string, over: Partial<Turn> = {}): Turn => ({ id, space_id: "", role, text, created, ...over });

const card = (over: Partial<Card> = {}): Card => ({
  id: "card_1",
  space_id: "",
  action: "propose_brief",
  label: "Change the brief to: file by April",
  args: {},
  state: "waiting",
  created: "2026-12-21T10:00:00Z",
  ...over,
});

const LEDGER: LedgerPage = { rows: [], totals: { calls: 0, cost_usd: 0, cost_estimated: true } };

async function open(hash: string, over: Partial<ReturnType<typeof useMain.getState>> = {}, strict = false) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [A, B], spacesLoad: "ready", engine, active: "", waiting: [], ...over });
  await act(async () => {
    render(
      strict ? (
        <StrictMode>
          <Shell />
        </StrictMode>
      ) : (
        <Shell />
      ),
    );
  });
}

const h1 = () => screen.getByRole("heading", { level: 1 }).textContent;
const panel = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  useSheet.setState({ open: false });
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.ledger).mockResolvedValue(LEDGER);
  vi.mocked(api.globalSpend).mockResolvedValue({ month: "2026-12", spent_usd: 0, held_usd: 0, cost_estimated: true, metered: ["muse", "claude_api", "openai_api"], unmetered: [] });
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  // what a turn's end reads besides the book: the projects, the ledger and core's counts
  vi.mocked(api.spaces).mockResolvedValue([A, B]);
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
});

describe("a page of her book", () => {
  const CONVERSATION = [
    turn("t1", "person", "What is due in April?", "2026-12-20T10:00:00Z"),
    turn("t2", "athena", "The first instalment.", "2026-12-20T10:00:05Z", {
      duration_ms: 4200,
      cost_usd: 0.00123,
      parts: [
        { kind: "tool", name: "recall", label: "Looked in what she keeps", class: "auto" },
        { kind: "card", card_id: "card_1" },
        { kind: "text", text: "The first instalment." },
      ],
    }),
  ];

  it("opens whole: what was asked, each step she took, her answer, how long it took and its cost (est.)", async () => {
    vi.mocked(api.conversation).mockResolvedValue(CONVERSATION);
    await open("#athena", { resolved: [card({ state: "approved", resolved: "2026-12-20T10:01:00Z" })] });
    const pages = panel("Pages");
    expect(within(pages).getByText("1 page, newest first")).toBeTruthy();
    const line = within(pages).getByRole("button", { name: /What is due in April/ });
    expect(line.textContent).toContain("The first instalment.");
    expect(line.textContent).toContain("$0.0012 at list prices");
    await act(async () => void fireEvent.click(line));
    expect(useMain.getState().route).toEqual({ view: "athena", page: "p1" });
    const record = screen.getByRole("region", { name: "Page 1" });
    expect(within(within(record).getByRole("region", { name: "You asked" })).getByText("What is due in April?")).toBeTruthy();
    const did = [...within(record).getByRole("region", { name: "What she did" }).querySelectorAll("li")].map((li) => li.textContent);
    expect(did).toEqual(["Looked in what she keeps", "Filed a card for your signature: Change the brief to: file by April", "Wrote to you"]);
    expect(within(within(record).getByRole("region", { name: "Her answer" })).getByText("The first instalment.")).toBeTruthy();
    expect(record.textContent).toContain("took 4.2 s");
    expect(record.textContent).toContain("$0.0012 at list prices");
  });

  it("#athena/p1 opens that page, and closing it returns the address to her book", async () => {
    vi.mocked(api.conversation).mockResolvedValue(CONVERSATION);
    await open("#athena/p1");
    expect(screen.getByRole("region", { name: "Page 1" })).toBeTruthy();
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(screen.queryByRole("region", { name: "Page 1" })).toBeNull();
    expect(useMain.getState().route).toEqual({ view: "athena" });
  });

  it("says when a reply was stopped, and when a question was left without an answer", async () => {
    vi.mocked(api.conversation).mockResolvedValue([
      turn("t1", "person", "Draft the letter", "2026-12-20T10:00:00Z"),
      turn("t2", "athena", "", "2026-12-20T10:00:05Z", { stopped: "the engine stopped answering", parts: [] }),
      turn("t3", "person", "Draft it again", "2026-12-21T10:00:00Z"),
    ]);
    await open("#athena");
    const pages = panel("Pages");
    expect(within(pages).getByRole("button", { name: /Draft it again/ }).textContent).toContain("No answer kept");
    expect(within(pages).getByRole("button", { name: /Draft the letter/ }).textContent).toContain("Stopped: the engine stopped answering");
  });

  it("says a reply the person stopped in their own language, as they stopped it", async () => {
    vi.mocked(api.conversation).mockResolvedValue([
      turn("t1", "person", "Draft the letter", "2026-12-20T10:00:00Z"),
      turn("t2", "athena", "Dear", "2026-12-20T10:00:05Z", { stopped: "You stopped it here.", stopped_code: { code: "engines.stopped", values: {} } }),
    ]);
    await open("#athena");
    act(() => setLocale("ar"));
    const page = await screen.findByRole("button", { name: /Draft the letter/ });
    expect(page.textContent).toContain("توقّف هنا بطلبك.");
    expect(page.textContent).not.toContain("You stopped");
  });

  it("says why the conversation could not be read, and reads again on the retry", async () => {
    vi.mocked(api.conversation).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open("#athena");
    const pages = panel("Pages");
    expect(within(pages).getByRole("alert").textContent).toContain("not reachable");
    vi.mocked(api.conversation).mockResolvedValue(CONVERSATION);
    await act(async () => void fireEvent.click(within(pages).getByRole("button", { name: "Try again" })));
    expect(within(panel("Pages")).getByRole("button", { name: /What is due in April/ })).toBeTruthy();
  });

  it("reads its pages again when a turn ends in the book's project", async () => {
    await open("#athena");
    expect(api.conversation).toHaveBeenCalledTimes(1);
    vi.mocked(api.conversation).mockResolvedValue(CONVERSATION);
    await act(async () => useMain.getState().handleEvent({ type: "turn_done", space_id: "", turn_id: "turn_1" } as AppEvent));
    expect(api.conversation).toHaveBeenCalledTimes(2);
    expect(within(panel("Pages")).getByRole("button", { name: /What is due in April/ })).toBeTruthy();
  });
});

describe("beside the pages", () => {
  it("lists what waits in the book's project only, and opens the signing sheet", async () => {
    const here = card();
    const elsewhere = card({ id: "card_2", space_id: "spc_b", label: "Order the seeds" });
    await open("#athena", { waiting: [here, elsewhere] });
    const waiting = panel("Waiting on your signature");
    expect([...waiting.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Change the brief to: file by AprilCore"]);
    await act(async () => void fireEvent.click(within(waiting).getByRole("button", { name: "Open what waits" })));
    expect(screen.getByRole("dialog", { name: "Review and sign" })).toBeTruthy();
  });

  it("says what was decided there and how each ended", async () => {
    await open("#athena", {
      resolved: [
        card({ state: "approved", resolved: "2026-12-21T10:01:00Z", outcome: "The brief now says: file by April." }),
        card({ id: "card_3", state: "declined", label: "Forget the old address", resolved: "2026-12-21T11:00:00Z" }),
        card({ id: "card_4", space_id: "spc_b", state: "approved", label: "Order the seeds" }),
      ],
    });
    const decided = [...panel("Decided").querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(decided).toHaveLength(2);
    expect(decided[0]).toMatch(/^Change the brief to: file by Aprilsigned · .* · The brief now says: file by April\.$/);
    expect(decided[1]).toMatch(/^Forget the old addressdeclined · /);
    cleanup();
    await open("#athena");
    expect(within(panel("Decided")).getByText("Nothing decided here yet.")).toBeTruthy();
    expect(within(panel("Waiting on your signature")).getByText("Nothing waits on you here.")).toBeTruthy();
  });

  it("what it cost: the total as the daemon estimated it, then month by month and each call one layer up", async () => {
    vi.mocked(api.ledger).mockResolvedValue({
      rows: [
        { id: 1, ts: "2026-12-20T10:00:05Z", surface: "turn", space_id: "", engine: "muse", model: "muse-spark", cost_usd: 0.0123, cost_estimated: true, latency_ms: 940, ok: true },
        { id: 2, ts: "2026-12-20T11:00:05Z", surface: "routine", space_id: "", engine: "claude_code", model: "", cost_estimated: false, latency_ms: 2100, ok: false, error: "engine_unavailable" },
      ],
      totals: { calls: 2, cost_usd: 0.0123, cost_estimated: true },
      months: [
        { month: "2026-12", calls: 2, cost_usd: 0.0123, cost_estimated: true },
        { month: "2026-11", calls: 4, cost_usd: 2.5, cost_estimated: false },
      ],
    });
    await open("#athena");
    expect(api.ledger).toHaveBeenCalledWith(50, "", 6);
    const costs = panel("What it cost");
    expect(within(costs).getByText("$0.0123 est.")).toBeTruthy();
    expect(within(costs).getByText("All 2 calls so far, in this book")).toBeTruthy();
    await act(async () => void fireEvent.click(within(costs).getByRole("button", { name: "Open What it cost" })));
    const column = screen.getByRole("complementary", { name: "About What it cost" });
    const lines = [...column.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(lines[0]).toBe("2026-12 · $0.0123 est.2 calls");
    expect(lines[1]).toBe("2026-11 · $2.504 calls");
    expect(lines[2]).toMatch(/^turn · muse-spark.* · \$0\.0123 est\.$/);
    expect(lines[3]).toMatch(/^routine · claude_code.* · Not billed · engine_unavailable$/);
  });

  it("says money billed, plan use and unpriced calls apart, and never $0 for a call with no price", async () => {
    vi.mocked(api.ledger).mockResolvedValue({
      rows: [
        { id: 1, ts: "2026-12-20T10:00:05Z", surface: "turn", space_id: "", engine: "claude_code", model: "opus", cost_usd: 0.4, cost_estimated: true, latency_ms: 940, ok: true },
        { id: 2, ts: "2026-12-20T11:00:05Z", surface: "turn", space_id: "", engine: "muse", model: "muse-new", input_tokens: 9, output_tokens: 9, cost_estimated: false, latency_ms: 5, ok: true },
      ],
      totals: { calls: 2, cost_usd: 0, cost_estimated: false, unpriced: 1, plan_calls: 1, plan_usd: 0.4 },
    });
    await open("#athena");
    const costs = panel("What it cost");
    expect(within(costs).getByText("No known price")).toBeTruthy();
    expect(within(costs).getByText("plan use worth $0.40 at list prices, 1 call with no known price")).toBeTruthy();
    expect(costs.textContent).not.toContain("$0.00");
    await act(async () => void fireEvent.click(within(costs).getByRole("button", { name: "Open What it cost" })));
    const lines = [...screen.getByRole("complementary", { name: "About What it cost" }).querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(lines[0]).toMatch(/ · worth \$0\.40 at list prices$/);
    expect(lines[1]).toMatch(/ · No known price$/);
  });

  it("formats money as estimates: four decimals under a dollar, two above, and a floor for the tiniest", () => {
    expect(usd(0.00123)).toBe("$0.0012");
    expect(usd(2.5)).toBe("$2.50");
    expect(usd(0.00001)).toBe("<$0.0001");
    expect(usd(0)).toBe("$0.0000");
  });
});

describe("whose book, and the book's addresses", () => {
  it("reads the active project's conversation, another one from the select, and an ask here goes to that project", async () => {
    await open("#athena", { active: "spc_b" });
    expect(h1()).toBe("Your conversation in Garden");
    expect(api.conversation).toHaveBeenLastCalledWith("spc_b");
    const whose = within(panel("Whose conversation")).getByRole("combobox", { name: "Whose conversation" }) as HTMLSelectElement;
    expect(whose.value).toBe("spc_b");
    await act(async () => void fireEvent.change(whose, { target: { value: "spc_a" } }));
    expect(h1()).toBe("Your conversation in Taxes");
    expect(api.conversation).toHaveBeenLastCalledWith("spc_a");
    expect(api.ledger).toHaveBeenLastCalledWith(50, "spc_a", 6);
    vi.mocked(daemon.streamRun).mockResolvedValue(undefined as never);
    fireEvent.change(screen.getByRole("textbox", { name: "Ask Athena" }), { target: { value: "What is still open?" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Send" })));
    expect(daemon.streamRun).toHaveBeenCalledWith({ text: "What is still open?", space_id: "spc_a" }, expect.any(Function), expect.any(AbortSignal));
    await act(async () => void fireEvent.change(screen.getByRole("combobox", { name: "Whose conversation" }), { target: { value: "" } }));
    expect(h1()).toBe("Your conversation in Core");
  });

  it("#athena/costs, reached from the book, focuses what it cost; #athena/waiting opens the signing sheet", async () => {
    await open("#athena");
    expect(useLayers.getState().focused).toBeNull();
    await act(async () => useMain.getState().navigate({ view: "athena", page: "costs" }));
    expect(window.location.hash).toBe("#athena/costs");
    expect(useLayers.getState().focused).toBe("costs");
    expect(screen.getByRole("complementary", { name: "About What it cost" })).toBeTruthy();
    cleanup();
    resetShell();
    await open("#athena/waiting", { waiting: [card()] });
    expect(screen.getByRole("dialog", { name: "Review and sign" })).toBeTruthy();
  });

  it("#athena/costs from outside the book, on a reload or from another place, focuses what it cost", async () => {
    // a reload, or a link: the shell's new stage is reset before the book's own effects, not after them
    await open("#athena/costs");
    expect(useLayers.getState().focused).toBe("costs");
    expect(screen.getByRole("complementary", { name: "About What it cost" })).toBeTruthy();
    cleanup();
    resetShell();
    // arriving from another place
    await open("#projects");
    expect(useLayers.getState().focused).toBeNull();
    await act(async () => useMain.getState().navigate({ view: "athena", page: "costs" }));
    expect(window.location.hash).toBe("#athena/costs");
    expect(useLayers.getState().focused).toBe("costs");
    expect(screen.getByRole("complementary", { name: "About What it cost" })).toBeTruthy();
    cleanup();
    resetShell();
    // under React's development check, which runs every effect twice on mount
    await open("#athena/costs", {}, true);
    expect(useLayers.getState().focused).toBe("costs");
  });

  it("#athena/report opens the book's project in Use, which holds its report", async () => {
    await open("#athena/report", { active: "spc_a" });
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_a", phase: "use" });
  });
});
