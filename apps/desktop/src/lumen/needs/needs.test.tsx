// A need in the window (docs/features/needs.md), over a mocked daemon: home's box starts one and its page
// asks the words; the page shows her answer, the parts marked assumed, the asks and the offer; a pick goes
// back as an answer; Keep makes it a project; the quiet list says when each goes.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { EngineStatus, Roadmap, SpaceSummary, Turn, TurnEvent } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn, useTurn } from "../shell/turn";
import { beginTurn, resetVoice, turnText, useVoice } from "../shell/words";
import { pageOf } from "./page";
import { daysLeft, forgetNeed, resetNeeds } from "./store";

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
const week = () => new Date(Date.now() + 7 * 86_400_000 - 60_000).toISOString();

const need: SpaceSummary = {
  id: "spc_n",
  name: "Price my flat",
  brief: "Price my flat",
  apps: [],
  hue: 30,
  created: "2026-12-22T10:00:00Z",
  updated: "2026-12-22T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  life: "once",
  expires: week(),
};

const ask = { id: "speed", ask: "How fast must it sell?", options: [{ id: "now", label: "This month" }, { id: "later", label: "No hurry" }] };

const reply: Turn = {
  id: "turn_a",
  space_id: "spc_n",
  role: "athena",
  text: "(Simulated) A first pass at the price.",
  created: "2026-12-22T10:00:05Z",
  parts: [
    {
      kind: "blocks",
      shown: {
        blocks: [{ id: "part-1", kind: "list", title: "First pass", span: 12, binding: { kind: "note" }, config: { fields: ["title"] } }],
        values: { "part-1": { assumed: 1, items: [{ id: "rec_1", space_id: "spc_n", kind: "note", key: "k", rev: 1, body: { title: "Comparable flats" }, by: "athena", created: "2026-12-22T10:00:01Z", origin: { kind: "model", ref: "assumed" } }] } },
        dropped: 0,
        reasons: [],
      },
    },
    { kind: "shape", asks: [ask] },
    { kind: "offer", life: "static", why: "You will likely come back to this." },
  ],
};
const person: Turn = { id: "turn_p", space_id: "spc_n", role: "person", text: "Price my flat", created: "2026-12-22T10:00:00Z" };

async function open(hash: string) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [], spacesLoad: "ready", engine, active: "", waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

const panel = (name: string) => screen.getByRole("region", { name });
const click = (el: Element) => act(async () => void fireEvent.click(el));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetNeeds();
  vi.mocked(api.needs).mockResolvedValue({ needs: [need] });
  vi.mocked(api.startNeed).mockResolvedValue({ need });
  vi.mocked(api.conversation).mockResolvedValue([person, reply]);
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.chores).mockResolvedValue([]);
  vi.mocked(api.spaces).mockResolvedValue([]);
  vi.mocked(api.spaceReport).mockRejectedValue(new Error("not read here"));
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
    const ev = (e: unknown) => on(e as TurnEvent);
    ev({ type: "start", turn_id: "t1", engine: "scripted", model: "scripted", simulated: true, seq: 1 });
    ev({ type: "done", turn_id: "t1", waiting: false, seq: 2 });
  });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
});

describe("what is typed on home", () => {
  it("starts a need, opens its page, and asks the words there with nothing asked first", async () => {
    await open("#home");
    const box = screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    expect(box.placeholder).toBe("What do you need?");
    fireEvent.change(box, { target: { value: "Price my flat" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));

    expect(api.startNeed).toHaveBeenCalledWith({ text: "Price my flat" });
    expect(window.location.hash).toBe("#p/spc_n");
    expect(daemon.streamRun).toHaveBeenCalledTimes(1);
    expect(daemon.streamRun).toHaveBeenCalledWith({ text: "Price my flat", space_id: "spc_n" }, expect.any(Function), expect.any(AbortSignal));
    expect(screen.queryByRole("navigation", { name: "Phases" })).toBeNull();
  });

  it("lists the needs not kept, each with when it goes, and keeps one from there", async () => {
    vi.mocked(api.keepNeed).mockResolvedValue({ space: { ...need, life: undefined, expires: undefined } });
    await open("#home");
    const list = panel("Needs you have not kept");
    expect(within(list).getByText("Price my flat")).toBeTruthy();
    expect(within(list).getByText("Goes in 7 days")).toBeTruthy();
    await click(within(list).getByRole("button", { name: "Keep" }));
    expect(api.keepNeed).toHaveBeenCalledWith("spc_n", { life: "static" });
  });
});

describe("a need's page", () => {
  it("shows her answer, the part marked assumed, the asks and the offer", async () => {
    await open("#p/spc_n/use");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Price my flat");
    expect(within(panel("Answer")).getByText(reply.text)).toBeTruthy();
    expect(within(panel("First pass")).getByText("Simulated · Assumed")).toBeTruthy();
    expect(within(panel("Shape it")).getByText("How fast must it sell?")).toBeTruthy();
    expect(within(panel("Keep this?")).getByText("You will likely come back to this.")).toBeTruthy();
    expect(screen.getByText("Goes in 7 days")).toBeTruthy();
    expect(daemon.streamRun).not.toHaveBeenCalled(); // coming back asks nothing
  });

  it("reads her words as a real model writes them: bold, a list and a table, with no marker left", async () => {
    // Sonnet's words on a need's page (22 Dec 2026), shortened: markdown, not plain sentences.
    const words = "About **€80** in all.\n\n- Batch cook twice\n- No fish\n\n| Day | Dinner |\n|---|---|\n| 1 | Bolognese |";
    vi.mocked(api.conversation).mockResolvedValue([person, { ...reply, text: words }]);
    await open("#p/spc_n/use");
    const answer = panel("Answer");
    expect(within(answer).getByText("€80").tagName).toBe("STRONG");
    expect(within(answer).getByText("No fish").tagName).toBe("LI");
    expect(within(answer).getByRole("columnheader", { name: "Dinner" })).toBeTruthy();
    expect(answer.textContent).not.toMatch(/\*\*|\||^- /m);
  });

  it("reads the answer a project was kept with the same way", async () => {
    vi.mocked(api.conversation).mockResolvedValue([person, { ...reply, text: "Keep **this** in mind." }]);
    await open("#home");
    const kept: SpaceSummary = { ...need, life: "static", expires: undefined, kept_turn: "turn_a" };
    await act(async () => {
      useMain.setState({ spaces: [kept] });
      window.location.hash = "#p/spc_n/use";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(within(panel("The answer you kept")).getByText("this").tagName).toBe("STRONG");
  });

  it("kept as a project, stands without build-up or develop phases and offers no delivery", async () => {
    // Played on Sonnet (22 Dec 2026): a kept flat sale showed Build-up, Use and Develop and "It's
    // delivered. What next?", the steps of a project built up for software, on a page kept to wait.
    await open("#home");
    const kept: SpaceSummary = { ...need, life: "static", expires: undefined, kept_turn: "turn_a" };
    await act(async () => {
      useMain.setState({ spaces: [kept] });
      window.location.hash = "#p/spc_n/use";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(panel("The answer you kept")).toBeTruthy();
    expect(screen.queryByText("Build-up")).toBeNull();
    expect(screen.queryByText("Develop")).toBeNull();
    expect(screen.queryByText("It's delivered. What next?")).toBeNull();
    expect(screen.getByText("Its page")).toBeTruthy(); // its schedules and finds stay a step away
  });

  it("kept as a project, shows its schedules and what they found beside the answer", async () => {
    // Played on Sonnet (22 Dec 2026): the schedule set on a kept flat sale, and its finds, stood only on
    // "Its page".
    vi.mocked(api.spaceRoutines).mockResolvedValue([
      { id: "rtn_1", space_id: "spc_n", kind: "fetch", name: "New listings", cadence_s: 3600, ceiling_usd: 0.25, state: "on", can_wait: false, url: "http://127.0.0.1:8792/flats", ask: "two-room flats" },
    ]);
    vi.mocked(api.spaceRecords).mockResolvedValue([
      { id: "rec_f", space_id: "spc_n", kind: "note", key: "f", rev: 1, body: { title: "Flat by the park", tags: ["found"] }, by: "routine", created: "2026-12-22T10:00:00Z", origin: { kind: "site", ref: "http://127.0.0.1:8792" } },
    ]);
    await open("#home");
    const kept: SpaceSummary = { ...need, life: "static", expires: undefined, kept_turn: "turn_a" };
    await act(async () => {
      useMain.setState({ spaces: [kept] });
      window.location.hash = "#p/spc_n/use";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    const finds = panel("What the schedules found");
    expect(finds.textContent).toContain("New listings");
    expect(finds.textContent).toContain("Flat by the park");
    expect(panel("The answer you kept")).toBeTruthy();
  });

  it("gives the taller slot to the part with rows, not to the one that shows one figure", async () => {
    // Sonnet drew a wedding's budget as one figure, then the nine-line split (22 Dec 2026): the split got
    // the short slot and showed one line and "+8 more" under an almost empty panel of one figure.
    const stat = { id: "part-1", kind: "stat" as const, title: "Venue", span: 12, binding: { kind: "stat" as const, agg: "last" as const, field: "value" }, config: {} };
    const list = { id: "part-2", kind: "list" as const, title: "Full split", span: 12, binding: { kind: "stat" as const }, config: { fields: ["metric", "value"] } };
    const drew: Turn = { ...reply, parts: [{ kind: "blocks", shown: { blocks: [stat, list], values: {}, dropped: 0, reasons: [] } }, ...(reply.parts ?? []).slice(1)] };
    vi.mocked(api.conversation).mockResolvedValue([person, drew]);
    await open("#p/spc_n/use");
    const rows = (name: string) => panel(name).style.getPropertyValue("--lm-rows");
    expect([rows("Venue"), rows("Full split")]).toEqual(["1", "2"]);
  });

  it("sends a pick back as an answer", async () => {
    await open("#p/spc_n/use");
    await click(within(panel("Shape it")).getByRole("button", { name: "No hurry" }));
    expect(daemon.streamRun).toHaveBeenCalledWith(
      { text: "How fast must it sell? No hurry", space_id: "spc_n", answers: { speed: "later" } },
      expect.any(Function),
      expect.any(AbortSignal),
    );
  });

  it("keeps it from the offer, as offered", async () => {
    vi.mocked(api.keepNeed).mockResolvedValue({ space: need });
    await open("#p/spc_n/use");
    await click(within(panel("Keep this?")).getByRole("button", { name: "Keep as a project" }));
    expect(api.keepNeed).toHaveBeenCalledWith("spc_n", { life: "static" });
  });

  it("kept as open-ended, opens on its roadmap beside the answer it was kept with, and on the page when asked", async () => {
    const roadmap: Roadmap = { priorities: [], goals: [], autonomy: "written", containment: "none", agents: [], checks: [], setup: [], unsandboxed_agreed: false, drafting: true };
    vi.mocked(api.roadmap).mockResolvedValue(roadmap);
    await open("#home");
    const kept: SpaceSummary = { ...need, life: "open", expires: undefined, kept_turn: "turn_a" };
    await act(async () => {
      useMain.setState({ spaces: [kept] });
      window.location.hash = "#p/spc_n/use";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.getByRole("region", { name: "Roadmap" })).toBeTruthy();
    expect(within(panel("The answer you kept")).getByText(reply.text)).toBeTruthy();
    await click(within(panel("The answer you kept")).getByRole("button", { name: "Open the whole page you kept" }));
    expect(screen.queryByRole("region", { name: "Roadmap" })).toBeNull();
    await click(within(panel("The answer you kept")).getByRole("button", { name: "Back to the roadmap" }));
    expect(screen.getByRole("region", { name: "Roadmap" })).toBeTruthy();
  });

  it("says when the need is gone", async () => {
    vi.mocked(api.needs).mockResolvedValue({ needs: [] });
    await open("#p/spc_gone/use");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("This project is gone");
  });
});

describe("forgetting a need", () => {
  it("takes its words off the screen too, and leaves another project's standing", async () => {
    beginTurn("Price my flat");
    turnText("A first pass.");
    useTurn.setState({ spaceId: "spc_other" });
    await forgetNeed("spc_n");
    expect(useVoice.getState().full).toBe("A first pass.");
    useTurn.setState({ spaceId: "spc_n" });
    await forgetNeed("spc_n");
    expect([useVoice.getState().full, useVoice.getState().you, useTurn.getState().spaceId]).toEqual(["", null, ""]);
  });
});

describe("what a page is read from", () => {
  it("is the newest reply for words and asks, and the last drawn parts and offer", () => {
    const later: Turn = { ...reply, id: "turn_b", text: "Words only.", parts: [{ kind: "text", text: "Words only." }] };
    const page = pageOf([person, reply, later]);
    expect([page.answer, page.asks, page.blocks.length, page.offer?.life, page.asked]).toEqual(["Words only.", [], 1, "static", "Price my flat"]);
    expect(pageOf([person, { ...later, stopped: "No engine" }]).stopped).toBe("No engine");
    expect(daysLeft({ ...need, expires: "2026-12-22T11:00:00Z" }, new Date("2026-12-22T10:00:00Z"))).toBe(1);
  });
});
