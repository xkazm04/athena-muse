// The window's store, where a test of the shell does not reach: what `turn_done` says ended.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../lib/api";
import { notifyNudge } from "../lib/notify";
import { resetMain, useMain } from "./store";

vi.mock("../lib/api");
vi.mock("../lib/notify");

afterEach(() => resetMain());

describe("turn_done", () => {
  it("names the project and the turn that ended, numbered so a repeat is new", () => {
    useMain.getState().handleEvent({ type: "turn_done", space_id: "spc_a", turn_id: "turn_1" });
    expect(useMain.getState().turnDone).toEqual({ space: "spc_a", turn: "turn_1", n: 1 });
    useMain.getState().handleEvent({ type: "turn_done", space_id: "" });
    expect(useMain.getState().turnDone).toEqual({ space: "", turn: "", n: 2 });
  });
});

describe("partner", () => {
  it("counts each line added to the conversation outside any project, and has the notifier look at it", () => {
    const e = { type: "partner" as const };
    useMain.getState().handleEvent(e);
    useMain.getState().handleEvent(e);
    expect(useMain.getState().partnerRev).toBe(2);
    expect(notifyNudge).toHaveBeenCalledWith(e);
  });
});

describe("events were missed", () => {
  it("reads again what the store holds", async () => {
    vi.clearAllMocks();
    vi.mocked(api.spaces).mockResolvedValue([]);
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.activeSpace).mockResolvedValue({ space_id: "spc_b" });
    vi.mocked(api.memory).mockResolvedValue({ items: [], total: 0 } as never);
    vi.mocked(api.spaceSites).mockResolvedValue([]);
    useMain.setState({ sites: { spc_a: [] }, spaces: [{ id: "spc_a" } as never], spaceRevs: { spc_a: 2 } });
    useMain.getState().handleEvent({ type: "resync" });
    expect(useMain.getState().spaceRevs).toEqual({ spc_a: 3 });
    await vi.waitFor(() => expect(useMain.getState().active).toBe("spc_b"));
    for (const read of [api.spaces, api.ledger, api.engine, api.settings]) expect(read).toHaveBeenCalled();
    expect(api.cards).toHaveBeenCalledWith("waiting");
    expect(api.spaceSites).toHaveBeenCalledWith("spc_a");
    expect(useMain.getState()).toMatchObject({ resynced: 1, cardsRev: 1, waysRev: 1, friendsRev: 1, memoryRev: 1, turnDone: { n: 1 }, appsChanged: { n: 1 } });
  });
});

describe("a site", () => {
  it("reads the projects again when it is the first thing in an empty one, and not otherwise", () => {
    resetMain();
    vi.clearAllMocks();
    vi.mocked(api.spaces).mockResolvedValue([]);
    const one = { id: "spc_a", name: "A", brief: "", apps: [], hue: 1, created: "", updated: "", counts: { episodes: 0, facts: 0 } };
    const site = { origin: "https://a.example" } as never;
    useMain.setState({ spaces: [{ ...one, empty: true }, { ...one, id: "spc_b" }] });
    useMain.getState().handleEvent({ type: "site", space_id: "spc_b", site });
    expect(api.spaces).not.toHaveBeenCalled();
    useMain.getState().handleEvent({ type: "site", space_id: "spc_a", site });
    expect(api.spaces).toHaveBeenCalledTimes(1);
  });
});

describe("a card filed or resolved", () => {
  const card = { id: "card_1", space_id: "spc_a", action: "add_app" as const, label: "Add", args: {}, state: "waiting" as const, created: "2026-12-21T10:00:00Z" };
  beforeEach(() => {
    resetMain();
    vi.clearAllMocks();
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.spaces).mockResolvedValue([]);
  });

  it("reads the projects again after each event, so a badge counts what waits now", async () => {
    useMain.getState().handleEvent({ type: "card_filed", card });
    expect(api.spaces).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    useMain.getState().handleEvent({ type: "card_resolved", card: { ...card, state: "approved" } });
    await vi.waitFor(() => expect(api.spaces).toHaveBeenCalledTimes(2));
    expect(useMain.getState().cardsRev).toBe(2);
  });

  it("reads one round for a pile of cards, and one more for those filed while it was on its way", async () => {
    let answer: (list: []) => void = () => undefined;
    vi.mocked(api.spaces).mockImplementationOnce(() => new Promise((done) => (answer = done)));
    for (let i = 0; i < 5; i++) {
      useMain.getState().handleEvent({ type: "card_filed", card: { ...card, id: `card_${i}` } });
      await new Promise((done) => setTimeout(done, 0));
    }
    expect(api.spaces).toHaveBeenCalledTimes(1);
    answer([]);
    await vi.waitFor(() => expect(api.spaces).toHaveBeenCalledTimes(2));
    await new Promise((done) => setTimeout(done, 20));
    expect(api.spaces).toHaveBeenCalledTimes(2);
    expect(useMain.getState().cardsRev).toBe(5);
  });
});

describe("what is counted follows the clock", () => {
  let hidden = false;
  const see = (state: boolean) => {
    hidden = state;
    document.dispatchEvent(new Event("visibilitychange"));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 10, 23, 58));
    vi.clearAllMocks();
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (hidden ? "hidden" : "visible"));
    hidden = false;
    vi.mocked(api.spaces).mockResolvedValue([]);
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.memory).mockResolvedValue({ items: [], total: 0 } as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const started = async () => {
    await useMain.getState().loadAll().catch(() => undefined);
    await useMain.getState().loadAll().catch(() => undefined);
    vi.mocked(api.spaces).mockClear();
  };

  it("puts the merges of a line in the order they are signed", async () => {
    const merge = (run: string, on: string[]) => ({ id: run, action: "run_merge", args: { run, builds_on: on.map((r) => ({ run: r, goal: r })) } }) as never;
    vi.mocked(api.cards).mockImplementation(async (s) => (s === "waiting" ? [merge("r2", ["r1"]), merge("r1", [])] : []));
    await useMain.getState().loadCards();
    expect(useMain.getState().waiting.map((c) => c.id)).toEqual(["r1", "r2"]);
  });

  it("reads the waiting counts again when the local day turns, once", async () => {
    await started();
    vi.advanceTimersByTime(60_000);
    expect(api.spaces).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3 * 60_000);
    expect(api.spaces).toHaveBeenCalledTimes(1);
  });

  it("reads nothing while hidden, and reads when the person comes back", async () => {
    await started();
    see(true);
    vi.advanceTimersByTime(10 * 60_000);
    window.dispatchEvent(new Event("athena:back"));
    expect(api.spaces).not.toHaveBeenCalled();
    see(false);
    expect(api.spaces).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("athena:back")); // the same coming back, told twice
    expect(api.spaces).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    window.dispatchEvent(new Event("athena:back"));
    expect(api.spaces).toHaveBeenCalledTimes(2);
  });

  it("reads the waiting counts again when records change", () => {
    useMain.getState().handleEvent({ type: "records_changed", space_id: "spc_a", kinds: ["request"], revisions: 1 });
    expect(api.spaces).toHaveBeenCalledTimes(1);
  });
});

describe("a project erased", () => {
  const spaceA = { id: "spc_a", name: "Taxes", brief: "", apps: [], hue: 1, created: "", updated: "", counts: { episodes: 0, facts: 0 } };
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.spaces).mockResolvedValue([]);
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.activeSpace).mockResolvedValue({ space_id: "" });
    vi.mocked(api.memory).mockResolvedValue({ items: [], total: 0 } as never);
    useMain.setState({ spaces: [spaceA], active: "spc_a", waiting: [{ id: "card_1", space_id: "spc_a" } as never] });
  });

  it("here: cards and the active project follow, and files left behind are named until understood", async () => {
    vi.mocked(api.eraseSpace).mockResolvedValue({ id: "spc_a", episodes: 0, facts: 0, turns: 0, left: true });
    await useMain.getState().eraseSpace("spc_a");
    expect(useMain.getState().erasedLeft).toBe("Taxes");
    await vi.waitFor(() => expect(useMain.getState().waiting).toEqual([]));
    await vi.waitFor(() => expect(useMain.getState().active).toBe(""));
    useMain.getState().clearErasedLeft();
    expect(useMain.getState().erasedLeft).toBe("");
  });

  it("with nothing left says nothing", async () => {
    vi.mocked(api.eraseSpace).mockResolvedValue({ id: "spc_a", episodes: 0, facts: 0, turns: 0 });
    await useMain.getState().eraseSpace("spc_a");
    expect(useMain.getState().erasedLeft).toBe("");
  });

  it("in the other window: the same follow from the event", async () => {
    useMain.getState().handleEvent({ type: "space_changed", space_id: "spc_a", erased: true });
    await vi.waitFor(() => expect(useMain.getState().waiting).toEqual([]));
    await vi.waitFor(() => expect(useMain.getState().active).toBe(""));
  });
});
