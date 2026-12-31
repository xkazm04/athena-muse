// A need in the window (docs/features/needs.md), over a mocked daemon: what she offers on home starts one and
// its page asks the words; the page shows the parts marked assumed, and the decision panel over it her words and
// her questions; a pick goes back as an answer; Keep makes it a project; the quiet list says when each goes.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { OutlineSlot, Roadmap, ShownBlocks, SpaceSummary, Turn, TurnEvent } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { useMain } from "../../main/store";
import { closeTalk, openTalk } from "../home/whole";
import { useLocalPrefs } from "../prefs";
import { resetShell, useLayers } from "../shell/state";
import { resetTurn, useComing, useTurn } from "../shell/turn";
import { beginTurn, resetVoice, turnText, useVoice } from "../shell/words";
import { placesOf, unplaced } from "./outline";
import { pageOf } from "./page";
import { resetPartner } from "../partner/store";
import { daysLeft, forgetNeed, resetNeeds, useNeeds } from "./store";
import { panel } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { openShell } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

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
  await openShell(hash);
}

/** The decision panel over the page (Decision.tsx): her words and her questions. */
const decisions = () => screen.getByRole("dialog", { name: "Decisions" });
const click = (el: Element) => act(async () => void fireEvent.click(el));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  closeTalk();
  resetShell();
  resetVoice();
  resetTurn();
  resetNeeds();
  resetPartner();
  vi.mocked(api.needs).mockResolvedValue({ needs: [need] });
  vi.mocked(api.startNeed).mockResolvedValue({ need });
  vi.mocked(api.conversation).mockResolvedValue([person, reply]);
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.spaces).mockResolvedValue([]);
  vi.mocked(api.spaceReport).mockRejectedValue(new Error("not read here"));
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
    const ev = (e: unknown) => on(e as TurnEvent);
    ev({ type: "start", turn_id: "t1", engine: "scripted", model: "scripted", simulated: true, seq: 1 });
    ev({ type: "done", turn_id: "t1", waiting: false, seq: 2 });
  });
});

tidy();

describe("a need on home", () => {
  it("starts from what she offers under a reply: its page opens and asks her sentence there with nothing asked first", async () => {
    const offered: Turn = { ...reply, id: "turn_c", space_id: "", answers: "turn_q", text: "That can stand on a page.", parts: [{ kind: "text", text: "That can stand on a page." }, { kind: "begin", what: "page", text: "Price my flat" }] };
    vi.mocked(api.conversation).mockImplementation(async (id) => (id ? [] : [{ ...person, id: "turn_q", space_id: "", text: "What is my flat worth?" }, offered]));
    openTalk();
    await open("#home");
    await click(within(screen.getByRole("dialog", { name: "Everything we said" })).getByRole("button", { name: "Answer it on a page" }));

    expect(api.startNeed).toHaveBeenCalledWith({ text: "Price my flat" });
    expect(window.location.hash).toBe("#p/spc_n");
    expect(daemon.streamRun).toHaveBeenCalledTimes(1);
    expect(daemon.streamRun).toHaveBeenCalledWith({ text: "Price my flat", space_id: "spc_n" }, expect.any(Function), expect.any(AbortSignal));
    expect(screen.queryByRole("navigation", { name: "Phases" })).toBeNull();
  });

  it("lists the needs not kept, each with when it goes, and keeps one from there", async () => {
    vi.mocked(api.keepNeed).mockResolvedValue({ space: { ...need, life: undefined, expires: undefined } });
    openTalk();
    await open("#home");
    const list = screen.getByRole("complementary", { name: "Needs you have not kept" });
    expect(within(list).getByText("Price my flat")).toBeTruthy();
    expect(within(list).getByText("Goes in 7 days")).toBeTruthy();
    await click(within(list).getByRole("button", { name: "Keep" }));
    expect(api.keepNeed).toHaveBeenCalledWith("spc_n", { life: "static" });
  });
});

describe("a need's page", () => {
  it("shows the part marked assumed on the page, and her words and her question on the decision panel", async () => {
    await open("#p/spc_n/use");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Price my flat");
    expect(within(panel("First pass")).getByText("Simulated · Assumed")).toBeTruthy();
    expect(within(decisions()).getByText(reply.text)).toBeTruthy();
    expect(within(decisions()).getByRole("heading", { name: "How fast must it sell?" })).toBeTruthy();
    expect(decisions().getAttribute("data-place")).toBe("dock"); // beside a drawn page, never over it
    // the page only informs (COMPOSITION.md 3): no card of her answer, her asks or her offer on the grid
    for (const card of ["Answer", "Shape it", "Keep this?"]) expect(screen.queryByRole("region", { name: card })).toBeNull();
    const grid = panel("Price my flat");
    expect([...grid.querySelectorAll(".lm-panel:not([data-spare])")].map((p) => p.getAttribute("aria-label"))).toEqual(["First pass"]);
    expect(screen.getByText("Goes in 7 days")).toBeTruthy();
    expect(daemon.streamRun).not.toHaveBeenCalled(); // coming back asks nothing
  });

  it("reads her words as a real model writes them: bold, a list and a table, with no marker left", async () => {
    // Sonnet's words on a need's page (22 Dec 2026), shortened: markdown, not plain sentences.
    const words = "About **€80** in all.\n\n- Batch cook twice\n- No fish\n\n| Day | Dinner |\n|---|---|\n| 1 | Bolognese |";
    vi.mocked(api.conversation).mockResolvedValue([person, { ...reply, text: words }]);
    await open("#p/spc_n/use");
    const answer = decisions();
    expect(within(answer).getByText("€80").tagName).toBe("STRONG");
    // beside a question, her first whole sentence; the rest on asking (UI night)
    expect(within(answer).queryByText("No fish")).toBeNull();
    await click(within(answer).getByRole("button", { name: "Read all" }));
    expect(within(answer).getByText("No fish").tagName).toBe("LI");
    expect(within(answer).getByRole("columnheader", { name: "Dinner" })).toBeTruthy();
    expect(answer.querySelector(".lm-on-words")!.textContent).not.toMatch(/\*\*|\||^- /m);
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

  it("stands each part across the page, in reading order, until the page is measured", async () => {
    // Where nothing can be measured (here, no layout), the rule has no sizes: each part stands across the
    // page, as tall as what it holds. The rule itself is compose.test.ts's.
    const stat = { id: "part-1", kind: "stat" as const, title: "Venue", span: 12, binding: { kind: "stat" as const, agg: "last" as const, field: "value" }, config: {} };
    const list = { id: "part-2", kind: "list" as const, title: "Full split", span: 12, binding: { kind: "stat" as const }, config: { fields: ["metric", "value"] } };
    const drew: Turn = { ...reply, parts: [{ kind: "blocks", shown: { blocks: [stat, list], values: {}, dropped: 0, reasons: [] } }, ...(reply.parts ?? []).slice(1)] };
    vi.mocked(api.conversation).mockResolvedValue([person, drew]);
    await open("#p/spc_n/use");
    const size = (name: string) => ["--lm-span", "--lm-rows"].map((v) => panel(name).style.getPropertyValue(v));
    expect([size("Venue"), size("Full split")]).toEqual([
      ["12", "1"],
      ["12", "1"],
    ]);
    expect(panel("Venue").style.getPropertyValue("--lm-fit-w")).toBe(""); // not measured: no width of its own
  });

  it("measures a part once, and again only when what it holds changed; the stage says a need stands on it", async () => {
    const stat = { id: "part-1", kind: "stat" as const, title: "Venue", span: 12, binding: { kind: "stat" as const, agg: "last" as const, field: "value" }, config: {} };
    const list = { id: "part-2", kind: "list" as const, title: "Full split", span: 12, binding: { kind: "stat" as const }, config: { fields: ["metric", "value"] } };
    const drew = (second: string): Turn => ({ ...reply, parts: [{ kind: "blocks", shown: { blocks: [stat, { ...list, title: second }], values: {}, dropped: 0, reasons: [] } }, ...(reply.parts ?? []).slice(1)] });
    vi.mocked(api.conversation).mockResolvedValue([person, drew("Full split")]);
    // a page 1000 by 600, every part 400 by 200 however wide it is asked
    vi.stubGlobal("CSS", { escape: (s: string) => s });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 200));
    const set = vi.spyOn(Element.prototype, "setAttribute");
    const measured = () => set.mock.calls.flatMap(([name, value], i) => (name === "data-measuring" && value === "width" ? [(set.mock.contexts[i] as HTMLElement).dataset.lmPanel] : []));
    try {
      await open("#p/spc_n/use");
      expect(panel("Venue").style.getPropertyValue("--lm-fit-w")).not.toBe(""); // measured, and placed by it
      expect(measured().sort()).toEqual(["need-part-0-part-1", "need-part-0-part-2"]);
      expect(document.querySelector<HTMLElement>(".lm-stage__body")!.dataset.need).toBe("dock");

      set.mockClear();
      vi.mocked(api.conversation).mockResolvedValue([person, drew("The whole split")]);
      await act(async () => useMain.setState({ turnDone: { space: "spc_n", n: 1 } }));
      expect(panel("The whole split")).toBeTruthy();
      expect(measured()).toEqual(["need-part-0-part-2"]);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it("sends a pick back as an answer", async () => {
    await open("#p/spc_n/use");
    await click(within(decisions()).getByRole("button", { name: "No hurry" }));
    expect(daemon.streamRun).not.toHaveBeenCalled(); // kept until sent, with any other picks (ADR NEXT-n)
    await click(within(decisions()).getByRole("button", { name: "Send 1 answer" }));
    expect(daemon.streamRun).toHaveBeenCalledWith(
      { text: "How fast must it sell? No hurry", space_id: "spc_n", answers: { speed: "later" } },
      expect.any(Function),
      expect.any(AbortSignal),
    );
  });

  it("a pick while she still answers stops that turn in the daemon; leaving the page does not (ADR NEXT-f)", async () => {
    vi.mocked(api.stopTurn).mockResolvedValue({ turn_id: "t1", stopped: true });
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on, signal) => {
      on({ type: "start", turn_id: "t1", engine: "scripted", model: "scripted", simulated: true, seq: 1 } as TurnEvent);
      await new Promise<void>((done) => signal?.addEventListener("abort", () => done()));
    });
    useNeeds.setState({ needs: [need], load: "ready", first: { id: "spc_n", text: "Price my flat" } });
    await open("#p/spc_n/use");
    expect(useTurn.getState()).toMatchObject({ running: true, turnId: "t1" });
    await act(async () => useMain.getState().navigate({ view: "home" }));
    expect(useTurn.getState().running).toBe(false);
    expect(api.stopTurn).not.toHaveBeenCalled(); // she keeps working; the page reads her end when it comes

    // back on the page, a turn running in this window, then a pick while it still answers
    useNeeds.setState({ first: { id: "spc_n", text: "Price my flat" } });
    await act(async () => useMain.getState().navigate({ view: "lumen", id: "spc_n", phase: "use" }));
    await click(within(decisions()).getByRole("button", { name: "No hurry" }));
    await click(within(decisions()).getByRole("button", { name: "Send 1 answer" }));
    expect(api.stopTurn).toHaveBeenCalledWith("t1");
  });

  it("reads the page again when a turn it left ends in the daemon", async () => {
    vi.mocked(api.conversation).mockResolvedValue([person]);
    await open("#p/spc_n/use");
    expect(screen.queryByText(reply.text)).toBeNull();
    vi.mocked(api.conversation).mockResolvedValue([person, reply]);
    await act(async () => useMain.setState({ turnDone: { space: "spc_n", n: 1 } }));
    expect(within(decisions()).getByText(reply.text)).toBeTruthy();
  });

  it("says that she is answering to whoever comes before she is done, and that nobody answers only when that is so", async () => {
    const none = () => screen.queryByText(/Nothing has been answered yet/);
    // asked before the window was opened, and the daemon still answers
    vi.mocked(api.conversation).mockResolvedValue([person]);
    await open("#p/spc_n/use");
    expect(screen.getByText("Answering…").getAttribute("role")).toBe("status");
    expect(none()).toBeNull();
    cleanup();
    // asked a moment ago in this window, and not a word of it is kept yet
    vi.mocked(api.conversation).mockResolvedValue([]);
    useComing.setState({ turns: { spc_n: { turnId: null, stopping: false } } });
    await open("#p/spc_n/use");
    expect(screen.getByText("Answering…")).toBeTruthy();
    expect(none()).toBeNull();
    await act(async () => useComing.setState({ turns: {} }));
    expect(none()).toBeTruthy();
    expect(screen.queryByText("Answering…")).toBeNull();
  });

  it("keeps it from the closing question with the life picked; not now folds it and keeps nothing", async () => {
    const keep = { id: "keep", kind: "keep" as const, ask: "Shall I keep this as a project?", why: "You will likely come back to this.", options: [{ id: "static", label: "Keep it as a project", life: "static" as const }, { id: "open", label: "Keep it open-ended", life: "open" as const }, { id: "none", label: "Not now", life: "none" as const }] };
    vi.mocked(api.conversation).mockResolvedValue([person, { ...reply, parts: [...(reply.parts ?? []).filter((p) => p.kind !== "shape"), { kind: "shape", asks: [ask, keep] }] }]);
    vi.mocked(api.keepNeed).mockResolvedValue({ space: need });
    await open("#p/spc_n/use");
    // one question at a time: the closing one is the last step
    await click(within(decisions()).getByRole("button", { name: "Shall I keep this as a project?" }));
    const asked = within(decisions()).getByRole("group", { name: "Shall I keep this as a project?" });
    await click(within(asked).getByRole("button", { name: /^Not now/ }));
    expect(api.keepNeed).not.toHaveBeenCalled();
    await click(within(decisions()).getByRole("button", { name: /Shall I keep this as a project\?.*Not now/ }));
    await click(within(decisions()).getByRole("button", { name: /^Keep it open-ended/ }));
    expect(api.keepNeed).toHaveBeenCalledWith("spc_n", { life: "open" });
  });

  it("keeps it from its head", async () => {
    vi.mocked(api.keepNeed).mockResolvedValue({ space: need });
    await open("#p/spc_n/use");
    await click(screen.getByRole("button", { name: "Keep" }));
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
    // a reply in threads may send its questions again (played on Sonnet, 23 Dec 2026): the last stand
    const again = { ...ask, id: "speed-2", ask: "Which part of the city?" };
    expect(pageOf([person, { ...reply, parts: [{ kind: "shape", asks: [ask] }, { kind: "shape", asks: [ask, again] }] }]).asks).toEqual([ask, again]);
    expect(daysLeft({ ...need, expires: "2026-12-22T11:00:00Z" }, new Date("2026-12-22T10:00:00Z"))).toBe(1);
  });
});

// --- a reply in threads (ADR NEXT-e): the outline first, its parts filling it in place ---

const route: OutlineSlot = { id: "slot-route", kind: "timeline", title: "The route", holds: "Where you sleep each night", lines: 4, variant: "route" };
const book: OutlineSlot = { id: "slot-book", kind: "checklist", title: "Book first", holds: "What sells out before April", lines: 3 };
const bookPart: ShownBlocks = {
  blocks: [{ id: "slot-book", kind: "checklist", title: "Book first", span: 12, binding: { kind: "item", filter: { list: "Book first" } }, config: {} }],
  values: { "slot-book": { checklist: { items: [{ record_id: "rec_b", key: "Book first/flights", text: "Flights", done: false }], done: 0, total: 1, more: 0 } } },
  dropped: 0,
  reasons: [],
};

describe("a need's page drawn in threads", () => {
  it("outlines each part in its place while it is built, fills it when it comes, and says why one failed", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    vi.mocked(api.conversation).mockResolvedValue([person]);
    vi.mocked(api.spaceRecords).mockResolvedValue([]);
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
      const ev = (e: unknown) => on(e as TurnEvent);
      ev({ type: "start", turn_id: "t1", engine: "scripted", model: "scripted", simulated: true, seq: 1 });
      ev({ type: "outline", turn_id: "t1", seq: 2, slots: [route, book], character: { preset: "journey", warmth: "warm", voice: "round", density: "even", shape: "soft", material: "glass", tempo: "even", hue: 200, by: "athena", why: "A trip." } });
      ev({ type: "slot", turn_id: "t1", seq: 3, id: "slot-route", state: "building" });
      ev({ type: "text", turn_id: "t1", seq: 4, delta: "Two weeks fit three cities." });
      await held;
      ev({ type: "blocks", turn_id: "t1", seq: 5, shown: bookPart });
      ev({ type: "slot", turn_id: "t1", seq: 6, id: "slot-route", state: "failed", reason: "The model could not build it: busy", reason_code: { code: "needs.slot.engine", values: { why: "busy" } } });
      ev({ type: "done", turn_id: "t1", waiting: false, seq: 7 });
    });
    useNeeds.setState({ needs: [need], load: "ready", first: { id: "spc_n", text: "Plan Japan" } });
    await open("#p/spc_n/use");
    // mid-build: both slots stand dashed in their places, one building, one waiting; her words already there
    const routing = panel("The route");
    expect(within(routing).getByText("Where you sleep each night")).toBeTruthy();
    expect(within(routing).getByText("Building")).toBeTruthy();
    expect(routing.querySelector(".lm-on-slot[data-building]")).toBeTruthy();
    expect(within(panel("Book first")).getByText("Waiting")).toBeTruthy();
    expect(within(decisions()).getByText("Two weeks fit three cities.")).toBeTruthy();
    // the look she chose is on the need at once, before the list is read again
    expect(useNeeds.getState().needs[0]?.character?.preset).toBe("journey");
    vi.mocked(api.conversation).mockResolvedValue([
      person,
      { ...reply, text: "Two weeks fit three cities.", parts: [{ kind: "outline", slots: [route, book], failed: ["slot-route"] }, { kind: "blocks", shown: bookPart }] },
    ]);
    await act(async () => release());
    expect(within(panel("Book first")).getByText("Flights")).toBeTruthy();
    expect(panel("Book first").querySelector(".lm-on-slot")).toBeNull();
    expect(within(panel("The route")).getByText("The model could not build it: busy")).toBeTruthy();
  });

  it("is read back from the turn: the outline's order, its parts, and the slots not filled", () => {
    const drawn: Turn = { ...reply, parts: [{ kind: "outline", slots: [route, book], failed: ["slot-route"] }, { kind: "blocks", shown: bookPart }] };
    const page = pageOf([person, reply, drawn]);
    expect([page.outline.map((s) => s.id), page.failed, page.blocks.length]).toEqual([["slot-route", "slot-book"], ["slot-route"], 1]);
    const places = placesOf(page.outline, page.blocks, {}, page.failed, false);
    expect(places.map((p) => p.state)).toEqual(["failed", "filled"]);
    expect(placesOf([route, book], [], { "slot-book": { state: "building" } }, [], true).map((p) => p.state)).toEqual(["waiting", "building"]);
    expect(placesOf([route], [], {}, [], false)[0]?.state).toBe("failed"); // the reply ended before it was built
    expect(unplaced([book], [bookPart, reply.parts![0]!.kind === "blocks" ? reply.parts![0]!.shown : bookPart]).map((s) => s.blocks[0]?.id)).toEqual(["part-1"]);
    // a plain ask drawn in threads: an outline of no slots, so no parts stand from the reply before
    const plain: Turn = { ...reply, id: "turn_c", text: "APR is the yearly cost.", parts: [{ kind: "outline", slots: [] }] };
    expect(pageOf([person, reply, plain]).blocks).toEqual([]);
  });
});

// --- questions first (COMPOSITION.md 1, ADR NEXT-m): the page waits for the answers that set its scope ---

describe("a need that starts with its questions", () => {
  const scope = { id: "ask-where", kind: "scope" as const, ask: "Where will you marry?", options: [{ id: "city", label: "In the city" }, { id: "country", label: "In the country" }] };
  const asking: Turn = { ...reply, text: "A September wedding for 90. I'll ask a few things first.", parts: [{ kind: "outline", slots: [route, book], mode: "questions" }, { kind: "shape", asks: [scope] }] };

  it("stands its parts as outlines drawn after the answers, none failed, and marks a draft project", async () => {
    vi.mocked(api.conversation).mockResolvedValue([person, asking]);
    await open("#p/spc_n/use");
    for (const title of ["The route", "Book first"]) {
      const slot = panel(title);
      expect(within(slot).getByText("Drawn after your answers")).toBeTruthy();
      expect(within(slot).queryByText("Waits for your answers")).toBeNull(); // its tag says it, once
      expect(within(slot).queryByText("The reply ended before this part was built.")).toBeNull();
    }
    expect(screen.getAllByText("Draft project")).toHaveLength(2); // in the head, and on the decision panel
    // every part waits for the answers, so the questions stand in the centre (the owner: "center Q&A")
    expect(decisions().getAttribute("data-place")).toBe("centre");
    expect(within(decisions()).getByText("Draft project")).toBeTruthy();
    expect(pageOf([person, asking])).toMatchObject({ mode: "questions", draft: true });
    const drawn: Turn = { ...reply, id: "turn_b", parts: [{ kind: "outline", slots: [book] }, { kind: "blocks", shown: bookPart }] };
    expect(pageOf([person, asking, person, drawn])).toMatchObject({ mode: "answer", draft: true }); // a draft until it is kept
  });

  it("says so while the turn still runs, from the outline's mode", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    vi.mocked(api.conversation).mockResolvedValue([person]);
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
      const ev = (e: unknown) => on(e as TurnEvent);
      ev({ type: "start", turn_id: "t1", engine: "scripted", model: "scripted", simulated: true, seq: 1 });
      ev({ type: "outline", turn_id: "t1", seq: 2, slots: [route, book], mode: "questions" });
      await held;
      ev({ type: "done", turn_id: "t1", waiting: false, seq: 3 });
    });
    useNeeds.setState({ needs: [need], load: "ready", first: { id: "spc_n", text: "Plan our wedding" } });
    await open("#p/spc_n/use");
    expect(useTurn.getState().mode).toBe("questions");
    expect(within(panel("Book first")).getByText("Drawn after your answers")).toBeTruthy();
    expect(within(decisions()).getByText("Draft project")).toBeTruthy();
    await act(async () => release());
  });
});

// --- the decision panel over the page (COMPOSITION.md 2, 3; ADR NEXT-m) ---

describe("the decision panel on a need's page", () => {
  const where = { id: "ask-where", kind: "scope" as const, ask: "Where will you marry?", options: [{ id: "city", label: "In the city" }, { id: "country", label: "In the country" }] };
  const style = { id: "ask-style", kind: "scope" as const, ask: "How formal is the day?", options: [{ id: "relaxed", label: "Relaxed" }, { id: "black-tie", label: "Black tie" }] };
  const asking: Turn = { ...reply, text: "A September wedding for 90.", parts: [{ kind: "shape", asks: [where, style] }] };

  it("is the page alone for a plain ask with no parts: her answer its words, with no panel around it", async () => {
    // played (UI night): a one-line answer stood in a "Decisions" panel with nothing to decide
    vi.mocked(api.conversation).mockResolvedValue([person, { ...reply, text: "17 × 23 is 391.", parts: [] }]);
    await open("#p/spc_n/use");
    expect(screen.queryByRole("dialog", { name: "Decisions" })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Her answer" })).getByText("17 × 23 is 391")).toBeTruthy(); // set large, its full stop dropped
    expect(panel("Price my flat").querySelectorAll(".lm-panel:not([data-spare])")).toHaveLength(0);
  });

  it("puts the overview first, across the page, and the other parts in the row it leaves", async () => {
    const overview = { id: "overview", kind: "overview" as const, title: "At a glance", span: 12, binding: { kind: "note" as const }, config: {} };
    const drew: Turn = { ...reply, parts: [{ kind: "blocks", shown: { blocks: [...(reply.parts![0]!.kind === "blocks" ? reply.parts![0]!.shown.blocks : []), overview], values: {}, dropped: 0, reasons: [] } }] };
    vi.mocked(api.conversation).mockResolvedValue([person, drew]);
    await open("#p/spc_n/use");
    const shown = () => [...panel("Price my flat").querySelectorAll<HTMLElement>(".lm-panel:not([data-spare])")];
    const sizes = () => shown().map((p) => [p.getAttribute("aria-label"), p.style.getPropertyValue("--lm-span"), p.style.getPropertyValue("--lm-rows")]);
    // docked or small, the overview first (unmeasured here, each across the page)
    expect(sizes()).toEqual([
      ["At a glance", "12", "1"],
      ["First pass", "12", "1"],
    ]);
    await click(within(decisions()).getByRole("button", { name: "Make the panel small" }));
    expect(sizes()).toEqual([
      ["At a glance", "12", "1"],
      ["First pass", "12", "1"],
    ]);
  });

  it("makes what she wrote the page when nothing is drawn, and docks the questions beside it (UI night: the job ad behind \"Read all\")", async () => {
    const ad = "Here is a draft. Fill in the brackets.\n\n**Be our first marketing person**\n\n[Company] makes [product] for [customer].";
    vi.mocked(api.conversation).mockResolvedValue([person, { ...asking, text: ad }]);
    await open("#p/spc_n/use");
    const page = panel("Price my flat").querySelector<HTMLElement>('[data-lm-panel="need-words"]')!;
    expect(page.getAttribute("aria-label")).toBe("What she wrote");
    expect(within(page).getByText(/makes \[product\]/)).toBeTruthy();
    expect(decisions().closest("[data-place]")!.getAttribute("data-place")).toBe("dock");
    // her first paragraph says what she wrote: it stays with the questions, and the page is the draft
    expect(within(decisions()).getByText("Here is a draft. Fill in the brackets.")).toBeTruthy();
    expect(within(page).queryByText(/Here is a draft/)).toBeNull();
    expect(within(decisions()).queryByText(/makes \[product\]/)).toBeNull();
    expect(within(decisions()).getByText("Where will you marry?")).toBeTruthy();
  });

  it("marks the panel's body scrolled, so its top fades rather than cut her words (UI night: the café's panel after an answer)", async () => {
    vi.mocked(api.conversation).mockResolvedValue([person, asking]);
    await open("#p/spc_n/use");
    const body = decisions().querySelector<HTMLElement>(".lm-dc__body")!;
    expect(body.hasAttribute("data-scrolled")).toBe(false);
    Object.defineProperty(body, "scrollTop", { configurable: true, value: 40 });
    body.dispatchEvent(new Event("scroll"));
    expect(body.hasAttribute("data-scrolled")).toBe(true);
    Object.defineProperty(body, "scrollTop", { configurable: true, value: 0 });
    body.dispatchEvent(new Event("scroll"));
    expect(body.hasAttribute("data-scrolled")).toBe(false);
  });

  it("keeps a note of two paragraphs with the questions, never as the page (UI night: the Spanish plan's note as \"What she wrote\")", async () => {
    const note = "You want enough Spanish for daily life. I'll ask a few things first.\n\nThe questions beside this message cover your level and your time, so the plan can be sized to your answers.";
    vi.mocked(api.conversation).mockResolvedValue([person, { ...asking, text: note }]);
    await open("#p/spc_n/use");
    expect(panel("Price my flat").querySelector('[data-lm-panel="need-words"]:not([data-spare])')).toBeNull();
    expect(within(decisions()).getByText(/I'll ask a few things first/)).toBeTruthy();
  });

  it("beside a lone part, sets her answer on the page with it, whole (UI night: the café's one small table on an empty page)", async () => {
    const answer =
      "With a fixed weekly delivery, count stock just before each order deadline. Order enough to last until the delivery after the one you're ordering for, plus about two days' spare, minus what you already have.\n\nI assumed one delivery a week.";
    vi.mocked(api.conversation).mockResolvedValue([person, { ...reply, text: answer }]);
    await open("#p/spc_n/use");
    const shown = [...panel("Price my flat").querySelectorAll<HTMLElement>(".lm-panel:not([data-spare])")];
    expect(shown.map((p) => p.getAttribute("aria-label")).sort()).toEqual(["First pass", "What she wrote"]);
    const words = shown.find((p) => p.getAttribute("aria-label") === "What she wrote")!;
    expect(within(words).getByText(/count stock just before each order deadline/)).toBeTruthy();
    expect(within(words).getByText("I assumed one delivery a week.")).toBeTruthy();
    expect(within(decisions()).queryByText(/count stock just before/)).toBeNull();
  });

  it("beside parts, makes a piece of writing past her note a part of the page, and keeps a short note with the questions", async () => {
    const body = Array.from({ length: 8 }, (_, n) => `**Section ${n + 1}.** ${"Words of the ad that run on. ".repeat(3)}`).join("\n\n");
    vi.mocked(api.conversation).mockResolvedValue([person, { ...reply, text: `Here is the ad redrawn.\n\n${body}` }]);
    await open("#p/spc_n/use");
    const shown = [...panel("Price my flat").querySelectorAll<HTMLElement>(".lm-panel:not([data-spare])")].map((p) => p.getAttribute("aria-label"));
    expect(shown).toEqual(["What she wrote", "First pass"]);
    expect(within(decisions()).getByText("Here is the ad redrawn.")).toBeTruthy();
    cleanup();
    vi.mocked(api.conversation).mockResolvedValue([person, { ...reply, text: "A first pass.\n\nCheck the listings first." }]);
    await open("#p/spc_n/use");
    expect([...panel("Price my flat").querySelectorAll<HTMLElement>(".lm-panel:not([data-spare])")].map((p) => p.getAttribute("aria-label"))).toEqual(["First pass"]);
  });

  it("lets a board that holds only its part's words stand aside, and the part stands (UI night: the café's three items over a table)", async () => {
    const overview = { id: "overview", kind: "overview" as const, title: "At a glance", span: 12, binding: { kind: "note" as const }, config: {} };
    const words = { kind: "board" as const, title: "When to reorder", assumed: false, tiles: [{ id: "part-1~a", label: "Comparable flats", item: "First pass/Comparable flats" }] };
    const blocks = [...(reply.parts![0]!.kind === "blocks" ? reply.parts![0]!.shown.blocks : []), overview];
    const values = { ...(reply.parts![0]!.kind === "blocks" ? reply.parts![0]!.shown.values : {}), overview: { overview: words } };
    const drew: Turn = { ...reply, parts: [{ kind: "blocks", shown: { blocks, values, dropped: 0, reasons: [] } }] };
    vi.mocked(api.conversation).mockResolvedValue([person, drew]);
    await open("#p/spc_n/use");
    const shown = [...panel("Price my flat").querySelectorAll<HTMLElement>(".lm-panel:not([data-spare])")];
    expect(shown.map((p) => p.getAttribute("aria-label"))).toEqual(["First pass"]);
  });

  it("opens an overview onto the parts it draws, whole, and a board gives its place to them (UI night, critic: an opened overview added nothing)", async () => {
    const overview = { id: "overview", kind: "overview" as const, title: "At a glance", span: 12, binding: { kind: "note" as const }, config: {} };
    const grouped = (kind: "collage" | "board") => ({
      kind,
      title: "At a glance",
      assumed: false,
      tiles: [
        { id: "part-1~a", label: "Comparable flats", item: "First pass/Comparable flats", price: 300, currency: "EUR", group: "Read" },
        { id: "part-1~b", label: "Energy label", item: "First pass/Energy label", price: 100, currency: "EUR", group: "Papers" },
      ],
    });
    const turn = (kind: "collage" | "board"): Turn => ({
      ...reply,
      parts: [
        {
          kind: "blocks",
          shown: {
            blocks: [...(reply.parts![0]!.kind === "blocks" ? reply.parts![0]!.shown.blocks : []), overview],
            values: { ...(reply.parts![0]!.kind === "blocks" ? reply.parts![0]!.shown.values : {}), overview: { overview: grouped(kind) } },
            dropped: 0,
            reasons: [],
          },
        },
      ],
    });
    vi.mocked(api.conversation).mockResolvedValue([person, turn("collage")]);
    await open("#p/spc_n/use");
    // at L0 the part it draws stands aside, and the graphic stands alone
    expect(panel("At a glance").querySelector(".lm-ov-drawn")).toBeNull();
    await act(async () => void useLayers.setState({ focused: "need-part-0-overview" }));
    const opened = panel("At a glance");
    expect(opened.querySelector(".lm-ov")).toBeTruthy(); // the collage stands, its part under it
    expect(within(opened).getByRole("region", { name: "First pass" }).textContent).toContain("Comparable flats");
    cleanup();
    vi.mocked(api.conversation).mockResolvedValue([person, turn("board")]);
    await open("#p/spc_n/use");
    await act(async () => void useLayers.setState({ focused: "need-part-0-overview" }));
    const board = panel("At a glance");
    expect(board.querySelector(".lm-ov-board")).toBeNull(); // the board's lines are the part's: it gives way
    expect(within(board).getByRole("region", { name: "First pass" })).toBeTruthy();
  });

  it("opens itself, is made small with Escape and opened again from its pill, and opens itself for the next turn", async () => {
    vi.mocked(api.conversation).mockResolvedValue([person, asking]);
    await open("#p/spc_n/use");
    await act(async () => void fireEvent.keyDown(decisions(), { key: "Escape" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const pill = screen.getByRole("button", { name: "2 questions open" });
    expect(document.activeElement).toBe(pill);
    expect(within(panel("Price my flat")).queryByText("A September wedding for 90.")).toBeNull();
    await click(pill);
    expect(document.activeElement).toBe(decisions());
    await act(async () => void fireEvent.click(within(decisions()).getByRole("button", { name: "Make the panel small" })));
    expect(screen.queryByRole("dialog")).toBeNull();
    // the next turn brings its questions: the panel opens itself
    await act(async () => void useTurn.setState({ spaceId: "spc_n", turnId: "t2" }));
    expect(decisions()).toBeTruthy();
  });

  it("streams her reply about one question into its thread, and her changed options replace that question's", async () => {
    vi.mocked(api.conversation).mockResolvedValue([person, asking]);
    const garden = { ...where, options: [...where.options, { id: "garden", label: "A garden by the river", note: "Outdoors, a tent if it rains", approach: "special" as const }] };
    const thread: Turn[] = [
      { id: "turn_q", space_id: "spc_n", role: "person", text: "Outdoors, by water", created: "2026-12-22T10:01:00Z" },
      { id: "turn_r", space_id: "spc_n", role: "athena", text: "A garden by the river, then.", created: "2026-12-22T10:01:02Z", parts: [{ kind: "tool", name: "ask", label: where.ask, class: "auto" }, { kind: "text", text: "A garden by the river, then." }, { kind: "shape", asks: [garden, style] }] },
    ];
    let finish: () => void = () => undefined;
    vi.mocked(api.askSay).mockImplementation(async (_space, _ask, _text, on) => {
      const ev = (e: unknown) => on(e as TurnEvent);
      ev({ type: "start", turn_id: "t_say", engine: "scripted", model: "scripted", simulated: true, seq: 1 });
      ev({ type: "text", turn_id: "t_say", delta: "A garden by the river, ", seq: 2 });
      ev({ type: "text", turn_id: "t_say", delta: "then.", seq: 3 });
      ev({ type: "shape", turn_id: "t_say", asks: [garden, style], seq: 4 });
      await new Promise<void>((done) => (finish = done));
      vi.mocked(api.conversation).mockResolvedValue([person, asking, ...thread]);
      ev({ type: "done", turn_id: "t_say", waiting: false, seq: 5 });
    });
    await open("#p/spc_n/use");
    await click(within(decisions()).getByRole("button", { name: "In my own words" }));
    const box = within(decisions()).getByRole("textbox", { name: "Say something about: Where will you marry?" });
    fireEvent.change(box, { target: { value: "Outdoors, by water" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(api.askSay).toHaveBeenCalledWith("spc_n", "ask-where", "Outdoors, by water", expect.any(Function), expect.any(AbortSignal));
    const said = within(decisions()).getByRole("list", { name: "What was said about it" });
    expect(within(said).getByText("Outdoors, by water")).toBeTruthy();
    expect(within(said).getByText("A garden by the river, then.")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Where will you marry?" })).getByRole("button", { name: /A garden by the river/ })).toBeTruthy();
    await click(within(decisions()).getByRole("button", { name: "Question 2: How formal is the day?" }));
    expect(within(screen.getByRole("group", { name: "How formal is the day?" })).getAllByRole("button")).toHaveLength(2);
    await click(within(decisions()).getByRole("button", { name: "Question 1: Where will you marry?" }));
    // ended, the page reads what was kept: the thread under its question, the question as it changed
    await act(async () => finish());
    expect(api.conversation).toHaveBeenLastCalledWith("spc_n");
    expect(within(within(decisions()).getByRole("list", { name: "What was said about it" })).getByText("Outdoors, by water")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Where will you marry?" })).getAllByRole("button")).toHaveLength(3);
    expect(pageOf([person, asking, ...thread])).toMatchObject({ answer: asking.text, asks: [garden, style], threads: { [where.ask]: [{ said: "Outdoors, by water", reply: "A garden by the river, then." }] } });
  });
});

describe("a list of thousands of needs", () => {
  it("draws what may fit, counts the rest, and finds one by its words", async () => {
    const needs = Array.from({ length: 1000 }, (_, i) => ({ ...need, id: `spc_n${i}`, name: `Price flat ${i}`, brief: "" }));
    vi.mocked(api.needs).mockResolvedValue({ needs });
    openTalk();
    await open("#home");
    const list = screen.getByRole("complementary", { name: "Needs you have not kept" });
    expect(list.querySelectorAll(".lm-on-item").length).toBeLessThan(61);
    await act(async () => void fireEvent.change(within(list).getByRole("searchbox", { name: "Find a need" }), { target: { value: "flat 987" } }));
    expect(list.querySelectorAll(".lm-on-item")).toHaveLength(1);
    expect(within(list).getByText("Price flat 987")).toBeTruthy();
    await act(async () => void fireEvent.change(within(list).getByRole("searchbox", { name: "Find a need" }), { target: { value: "zebra" } }));
    expect(within(list).getByText("No need matches.")).toBeTruthy();
  });
});
