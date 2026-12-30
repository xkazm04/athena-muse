// The window's store, where a test of the shell does not reach: what `turn_done` says ended.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../lib/api";
import { DaemonError } from "../lib/daemon";
import type { SpaceSummary } from "../lib/contract";
import { notifyNudge } from "../lib/notify";
import { settings } from "../lumen/meeting/testing/daemon";
import { setLimit } from "../lumen/settings/lab";
import { HELD, resetMain, useMain } from "./store";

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

describe("setting up a device", () => {
  it("is a conversation and no project: what happens in it asks for no project of that name", async () => {
    vi.clearAllMocks();
    vi.mocked(api.cards).mockResolvedValue([]);
    useMain.setState({ spacesLoad: "ready" });
    useMain.getState().handleEvent({ type: "turn_done", space_id: "setup", turn_id: "turn_1" });
    useMain.getState().handleEvent({ type: "card_filed", card: { id: "c1", space_id: "setup" } as never });
    await vi.waitFor(() => expect(api.cards).toHaveBeenCalled());
    expect(api.space).not.toHaveBeenCalled();
    expect(api.spaces).not.toHaveBeenCalled();
  });
});

describe("the settings", () => {
  it("stay the same object when they are answered again, and where one of them changed only that is new", () => {
    const { putSettings } = useMain.getState();
    putSettings(settings());
    const before = useMain.getState().settings!;
    putSettings(settings());
    expect(useMain.getState().settings).toBe(before);
    putSettings({ ...settings(), person: { name: "Jana" } });
    const now = useMain.getState().settings!;
    expect(now.person).toEqual({ name: "Jana" });
    expect(now.look).toBe(before.look);
  });
});

describe("a usage setting that was changed", () => {
  const read = () => vi.mocked(api.settings).mock.calls.length;
  const revs = () => [useMain.getState().waysRev, useMain.getState().updatesRev];
  const tell = () => useMain.getState().handleEvent({ type: "usage" });

  it("in this window is known here already, but for the ways, whose limits are reckoned with it", async () => {
    vi.clearAllMocks();
    vi.mocked(api.settings).mockResolvedValue(settings());
    vi.mocked(api.setUsageSetting).mockResolvedValue([]);
    const [ways, updates] = revs();
    await setLimit("keep_awake", true);
    tell();
    expect([read(), ...revs()]).toEqual([0, ways! + 1, updates]);
    tell(); // and one made elsewhere
    expect([read(), ...revs()]).toEqual([1, ways! + 2, updates! + 1]);
  });

  it("in this window is waited for no more when events were missed", async () => {
    vi.clearAllMocks();
    for (const list of [api.spaces, api.cards, api.spaceSites]) vi.mocked(list).mockResolvedValue([]);
    vi.mocked(api.activeSpace).mockResolvedValue({ space_id: "" });
    vi.mocked(api.memory).mockResolvedValue({ items: [], total: 0 } as never);
    vi.mocked(api.settings).mockResolvedValue(settings());
    vi.mocked(api.setUsageSetting).mockResolvedValue([]);
    await setLimit("keep_awake", true);
    useMain.getState().handleEvent({ type: "resync" });
    const [, updates] = revs();
    tell();
    expect(revs()[1]).toBe(updates! + 1);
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
    expect(useMain.getState()).toMatchObject({ offersRev: 1, resynced: 1, cardsRev: 1, waysRev: 1, friendsRev: 1, memoryRev: 1, turnDone: { n: 1 }, appsChanged: { n: 1 } });
  });
});

it("moves the renewal's own number, and no other", () => {
  const { updatesRev } = useMain.getState();
  useMain.getState().handleEvent({ type: "renewal" });
  expect(useMain.getState()).toMatchObject({ renewalRev: 1, updatesRev });
});

describe("a project on several computers", () => {
  it("moves that project's number, or the offers' when it is about none", () => {
    useMain.getState().handleEvent({ type: "both_changed", space_id: "spc_a" });
    expect(useMain.getState()).toMatchObject({ bothRevs: { spc_a: 1 }, offersRev: 0 });
    useMain.getState().handleEvent({ type: "both_changed" });
    expect(useMain.getState()).toMatchObject({ bothRevs: { spc_a: 1 }, offersRev: 1 });
  });
});

describe("a resync with many projects' routines held", () => {
  it("reads them in one answer, each project with its own", async () => {
    resetMain();
    vi.clearAllMocks();
    const ids = ["spc_0", "spc_1", "spc_2", "spc_3", "spc_4"];
    const spaces = ids.map((id) => ({ id }) as never);
    vi.mocked(api.spaces).mockResolvedValue(spaces);
    vi.mocked(api.everyRoutine).mockResolvedValue([{ id: "rtn_1", space_id: "spc_1" } as never]);
    useMain.setState({
      spaces,
      routines: Object.fromEntries(ids.map((id) => [id, { list: [], load: "ready" as const, problem: "" }])),
    });
    useMain.getState().handleEvent({ type: "resync" });
    await vi.waitFor(() => expect(useMain.getState().routines["spc_1"]?.list).toHaveLength(1));
    expect(useMain.getState().routines["spc_0"]).toEqual({ list: [], load: "ready", problem: "" });
    expect(api.everyRoutine).toHaveBeenCalledTimes(1);
    expect(api.spaceRoutines).not.toHaveBeenCalled();
  });
});

describe("going through many projects", () => {
  it("keeps the reports and sites of the last ones opened, the one on screen among them", async () => {
    resetMain();
    vi.clearAllMocks();
    vi.mocked(api.spaceReport).mockImplementation(async (id) => ({ space_id: id, blocks: [] }) as never);
    vi.mocked(api.spaceSites).mockResolvedValue([]);
    for (let i = 0; i < 30; i++) {
      await useMain.getState().loadReport(`spc_${i}`);
      await useMain.getState().loadSites(`spc_${i}`);
      await useMain.getState().loadReport("spc_first"); // looked at again in between
    }
    const { reports, sites } = useMain.getState();
    expect(Object.keys(reports)).toHaveLength(HELD);
    expect(reports["spc_first"]?.load).toBe("ready");
    expect(reports["spc_29"]?.load).toBe("ready");
    expect(Object.keys(sites)).toHaveLength(HELD);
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
    await vi.waitFor(() => expect(useMain.getState().cardsRev).toBe(2));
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
    await vi.waitFor(() => expect(useMain.getState().cardsRev).toBe(2)); // the first at once, the rest together
    await new Promise((done) => setTimeout(done, 20));
    expect(api.spaces).toHaveBeenCalledTimes(2);
  });
});

describe("what an event names", () => {
  const one = (id: string, more: Partial<SpaceSummary> = {}): SpaceSummary => ({ id, name: id, brief: "", apps: [], hue: 1, created: "", updated: "2027-01-01T10:00:00Z", counts: { episodes: 0, facts: 0 }, ...more });
  const list = () => [one("spc_a"), one("spc_b"), one("spc_c"), one("spc_d"), one("spc_e")];
  const say = (space_id: string) => useMain.getState().handleEvent({ type: "records_changed", space_id, kinds: ["request"], revisions: 1 });
  beforeEach(() => {
    resetMain();
    vi.clearAllMocks();
    vi.mocked(api.spaces).mockImplementation(async () => list());
    useMain.setState({ spaces: list(), spacesLoad: "ready" });
  });

  it("is read by itself, and every other project stays the same object", async () => {
    const before = useMain.getState().spaces;
    vi.mocked(api.space).mockResolvedValue(one("spc_b", { name: "Garden", updated: "2027-01-02T10:00:00Z" }));
    say("spc_b");
    await vi.waitFor(() => expect(useMain.getState().spaces[0]!.name).toBe("Garden")); // changed last, so first
    expect(useMain.getState().spaces.slice(1)).toEqual([before[0], before[2], before[3], before[4]]);
    expect(useMain.getState().spaces[1]).toBe(before[0]);
    expect(api.spaces).not.toHaveBeenCalled();
  });

  it("leaves the list itself alone when it says the same", async () => {
    const before = useMain.getState().spaces;
    vi.mocked(api.space).mockResolvedValue(one("spc_b"));
    say("spc_b");
    await vi.waitFor(() => expect(api.space).toHaveBeenCalled());
    await Promise.resolve();
    expect(useMain.getState().spaces).toBe(before);
    await useMain.getState().loadSpaces();
    expect(useMain.getState().spaces).toBe(before); // read whole, and still the same
  });

  it("is one read of the whole list for a burst over many projects", async () => {
    vi.mocked(api.space).mockImplementation(async (id) => one(id));
    for (const id of ["spc_a", "spc_b", "spc_c", "spc_d", "spc_e"]) say(id);
    await vi.waitFor(() => expect(api.spaces).toHaveBeenCalledTimes(1));
    expect(api.space).toHaveBeenCalledTimes(1); // the first, at once
  });

  it("moves the needs when it is one, or a project that was not known, and not for a project", async () => {
    const needs = () => useMain.getState().needsRev;
    vi.mocked(api.space).mockResolvedValueOnce(one("spc_a"));
    await useMain.getState().followSpace("spc_a");
    expect(needs()).toBe(0);
    vi.mocked(api.space).mockResolvedValueOnce(one("spc_n", { life: "once" }));
    await useMain.getState().followSpace("spc_n");
    expect(needs()).toBe(1);
    expect(useMain.getState().spaces.some((s) => s.id === "spc_n")).toBe(false);
    vi.mocked(api.space).mockResolvedValueOnce(one("spc_n"));
    await useMain.getState().followSpace("spc_n");
    expect(needs()).toBe(2);
    expect(useMain.getState().spaces.some((s) => s.id === "spc_n")).toBe(true);
  });

  it("takes a project that is gone off the list, and reads them all when one cannot be read", async () => {
    vi.mocked(api.space).mockRejectedValueOnce(new DaemonError(404, "unknown_ref", "no such project"));
    await useMain.getState().followSpace("spc_c");
    expect(useMain.getState().spaces.map((s) => s.id)).toEqual(["spc_a", "spc_b", "spc_d", "spc_e"]);
    vi.mocked(api.space).mockRejectedValueOnce(new DaemonError(500, "bad_request", "it broke"));
    await useMain.getState().followSpace("spc_a");
    expect(api.spaces).toHaveBeenCalledTimes(1);
    expect(useMain.getState().spaces).toHaveLength(5);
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

  it("a change of what core keeps reads no project: core is none", async () => {
    vi.mocked(api.space).mockClear();
    useMain.getState().handleEvent({ type: "space_changed", space_id: "" });
    await new Promise((done) => setTimeout(done, 50));
    expect(api.space).not.toHaveBeenCalled();
  });

  it("in the other window: the same follow from the event", async () => {
    useMain.getState().handleEvent({ type: "space_changed", space_id: "spc_a", erased: true });
    await vi.waitFor(() => expect(useMain.getState().waiting).toEqual([]));
    await vi.waitFor(() => expect(useMain.getState().active).toBe(""));
  });
});

it("the free trial moved: it is one of the ways she can think, and whether it can be chosen stands in the settings", () => {
  vi.clearAllMocks();
  vi.mocked(api.settings).mockResolvedValue(settings());
  const { waysRev, trialRev } = useMain.getState();
  useMain.getState().handleEvent({ type: "trial" });
  expect([useMain.getState().waysRev, useMain.getState().trialRev]).toEqual([waysRev + 1, trialRev + 1]);
  expect(api.settings).toHaveBeenCalledOnce();
});
