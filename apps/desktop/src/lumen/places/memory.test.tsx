// Memory as a Lumen place (ADR 0039, ADR 0099), over a mocked daemon: core's and a project's lists with where
// each memory came from, a fact told in the person's words, words changed in place, a memory forgotten on a
// hold and restored from Forgotten, a core fact moved back into a project, what paired computers hold
// otherwise, the core-recall switch, the select that changes whose memory, a read again on a change, and who
// else finds what was kept from the talk outside any project.
import { act, cleanup, fireEvent, screen, within, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, ForgottenRow, MemoryKind, MemoryRow, TidiedPage } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { A, B, space } from "./testing/spaces";
import { h1, hold, panel } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { openShell, type MainState } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const row = (id: string, line: string, over: Partial<MemoryRow> = {}): MemoryRow => ({ id, kind: "fact", line, created: "2026-12-20T10:00:00Z", space_id: "", by: "person", ...over });
const page = (rows: MemoryRow[], total = rows.length) => ({ rows, showing: rows.length, total });

/** Every word of each memory the daemon holds, where it is more than the listed line. */
let words: Record<string, string> = {};
let listed: MemoryRow[] = [];
/** The exchange a fact came from, where the daemon still holds one. */
let exchanges: Record<string, MemoryRow> = {};

/** The daemon's memory, per kind: what `api.memory(ref, kind)` answers. */
function remembers(facts: MemoryRow[], episodes: MemoryRow[] = [], totals: Partial<Record<MemoryKind, number>> = {}) {
  listed = [...facts, ...episodes];
  vi.mocked(api.memory).mockImplementation(async (_ref, kind) => (kind === "fact" ? page(facts, totals.fact) : page(episodes, totals.episode)));
}

async function open(hash: string, over: MainState = {}) {
  await openShell(hash, { spaces: [A, B], ...over });
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.forgotten).mockResolvedValue([]);
  vi.mocked(api.tidied).mockResolvedValue({ on: true, days: [] });
  vi.mocked(api.memoryConflicts).mockResolvedValue({ conflicts: [], total: 0 });
  vi.mocked(api.spaces).mockResolvedValue([A, B]);
  words = {};
  listed = [];
  exchanges = {};
  vi.mocked(api.memoryDetail).mockImplementation(async (ref, id) => {
    const found = listed.find((r) => r.id === id && r.space_id === ref);
    if (!found) throw new DaemonError(404, "unknown_ref", "no such memory here");
    const exchange = exchanges[id];
    return { row: found, text: words[id] ?? found.line, ...(exchange ? { exchange } : {}) };
  });
});

tidy();

describe("core's memory and a project's", () => {
  it("reads facts and exchanges apart, up to the daemon's most, each with where it came from, and says when only the newest show", async () => {
    remembers(
      [
        row("mem_1", "Prefers mornings", { by: "person", edited: "2026-12-21T10:00:00Z" }),
        row("mem_2", "Pays by card", { by: "device", device: "Studio PC" }),
      ],
      [row("ep_1", "Talked about the move", { kind: "episode", by: "athena" })],
      { fact: 5 },
    );
    await open("#projects/core");
    expect(h1()).toBe("What Athena keeps in core");
    expect(api.memory).toHaveBeenCalledWith("", "fact", 200);
    expect(api.memory).toHaveBeenCalledWith("", "episode", 200);
    const facts = panel("Facts");
    expect(within(facts).getByText("the newest 2 of 5")).toBeTruthy();
    expect(within(facts).getByRole("button", { name: /Prefers mornings/ }).textContent).toMatch(/you told her · .* · your words/);
    expect(within(facts).getByRole("button", { name: /Pays by card/ }).textContent).toContain("from Studio PC");
    const episodes = panel("Exchanges");
    expect(within(episodes).getByText("1 exchange")).toBeTruthy();
    expect(within(episodes).getByRole("button", { name: /Talked about the move/ }).textContent).toContain("she noted it");
  });

  it("says who else finds what was kept from the talk outside any project: nobody, or the one project it was about", async () => {
    remembers(
      [row("mem_1", "Climbs on Sundays", { personal: true }), row("mem_2", "Pays by card")],
      [row("ep_1", "How are the taxes?", { kind: "episode", about: "spc_a" }), row("ep_2", "How was the trip?", { kind: "episode", personal: true }), row("ep_3", "And the old flat?", { kind: "episode", about: "spc_gone" })],
    );
    await open("#projects/core");
    const one = (list: string, name: RegExp) => within(panel(list)).getByRole("button", { name });
    expect(one("Facts", /Climbs on Sundays/).textContent).toContain("Between you two");
    expect(one("Facts", /Climbs on Sundays/).textContent).toContain("no project, agent or app finds it");
    expect(one("Facts", /Pays by card/).querySelector(".lm-pl-found")).toBeNull();
    expect(one("Exchanges", /How are the taxes/).textContent).toContain("About Taxes");
    expect(one("Exchanges", /How are the taxes/).textContent).toContain("no other project finds it");
    expect(one("Exchanges", /And the old flat/).textContent).toContain("About a project of yours"); // the projects are not read yet
    await act(async () => void fireEvent.click(one("Exchanges", /How was the trip/)));
    expect(screen.getByText("Nobody. No project, agent or app does, and it stays on this computer.")).toBeTruthy();
  });

  it("says so when nothing is kept yet", async () => {
    await open("#projects/spc_a/memory");
    expect(h1()).toBe("What Athena keeps in Taxes");
    expect(within(panel("Facts")).getByText("No facts yet.")).toBeTruthy();
    expect(within(panel("Exchanges")).getByText("No exchanges kept yet.")).toBeTruthy();
    expect(within(panel("Forgotten")).getByText("Nothing forgotten in the last day.")).toBeTruthy();
  });

  it("switches whose memory it reads from one select: core's or any project's", async () => {
    await open("#projects/spc_a/memory");
    const whose = within(panel("Whose memory")).getByRole("combobox", { name: "Whose memory" }) as HTMLSelectElement;
    expect([...whose.options].map((o) => o.textContent)).toEqual(["Core", "Taxes", "Garden"]);
    expect(whose.value).toBe("spc_a");
    await act(async () => void fireEvent.change(whose, { target: { value: "spc_b" } }));
    expect(useMain.getState().route).toEqual({ view: "memory", id: "spc_b" });
    expect(h1()).toBe("What Athena keeps in Garden");
    await act(async () => void fireEvent.change(screen.getByRole("combobox", { name: "Whose memory" }), { target: { value: "" } }));
    expect(useMain.getState().route).toEqual({ view: "core" });
    expect(h1()).toBe("What Athena keeps in core");
  });

  it("reads again when a memory changes or a turn ends", async () => {
    await open("#projects/spc_a/memory");
    const reads = vi.mocked(api.memory).mock.calls.length;
    remembers([row("mem_9", "The accountant is Ana", { space_id: "spc_a" })]);
    await act(async () => useMain.getState().handleEvent({ type: "memory_changed", space_id: "spc_a" } as AppEvent));
    expect(vi.mocked(api.memory).mock.calls.length).toBeGreaterThan(reads);
    expect(within(panel("Facts")).getByRole("button", { name: /The accountant is Ana/ })).toBeTruthy();
    const after = vi.mocked(api.memory).mock.calls.length;
    await act(async () => useMain.getState().handleEvent({ type: "turn_done", space_id: "spc_a", turn_id: "turn_1" } as AppEvent));
    await waitFor(() => expect(vi.mocked(api.memory).mock.calls.length).toBeGreaterThan(after));
  });

  it("names a project that is not among the person's", async () => {
    await open("#projects/spc_gone/memory");
    expect(h1()).toBe("This project is gone");
  });
});

describe("telling Athena something", () => {
  it("keeps a fact only with words in it, reads the list again, and keeps a refusal beside the form", async () => {
    await open("#projects/core");
    const facts = panel("Facts");
    const box = within(facts).getByRole("textbox", { name: "Tell Athena something to keep" });
    const keep = within(facts).getByRole("button", { name: "Keep" }) as HTMLButtonElement;
    fireEvent.change(box, { target: { value: "   " } });
    expect(keep.disabled).toBe(true);
    vi.mocked(api.addMemory).mockRejectedValueOnce(new DaemonError(400, "bad_request", "A fact has at most 500 characters."));
    fireEvent.change(box, { target: { value: "Prefers mornings" } });
    await act(async () => void fireEvent.click(keep));
    expect(api.addMemory).toHaveBeenCalledWith("", "Prefers mornings");
    expect(within(facts).getByRole("alert").textContent).toBe("A fact has at most 500 characters.");
    expect((box as HTMLInputElement).value).toBe("Prefers mornings");
    vi.mocked(api.addMemory).mockResolvedValueOnce(row("mem_3", "Prefers mornings"));
    remembers([row("mem_3", "Prefers mornings")]);
    await act(async () => void fireEvent.click(keep));
    expect((box as HTMLInputElement).value).toBe("");
    expect(within(panel("Facts")).queryByRole("alert")).toBeNull();
    expect(within(panel("Facts")).getByRole("button", { name: /Prefers mornings/ })).toBeTruthy();
  });
});

describe("one memory, one layer down", () => {
  const openFact = async (hash: string, fact: MemoryRow, over: Parameters<typeof open>[1] = {}) => {
    remembers([fact]);
    await open(hash, over);
    await act(async () => void fireEvent.click(within(panel("Facts")).getByRole("button", { name: new RegExp(fact.line) })));
    return screen.getByRole("region", { name: "A fact" });
  };

  it("changes its words in place, saving only new words, and says a refusal in the daemon's words", async () => {
    const record = await openFact("#projects/spc_a/memory", row("mem_1", "Files in April", { space_id: "spc_a" }));
    const save = within(record).getByRole("button", { name: "Save the words" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const words = within(record).getByRole("textbox", { name: "Its words" });
    fireEvent.change(words, { target: { value: "  " } });
    expect(save.disabled).toBe(true);
    vi.mocked(api.editMemory).mockRejectedValueOnce(new DaemonError(409, "bad_request", "That memory was forgotten meanwhile."));
    fireEvent.change(words, { target: { value: " Files in May " } });
    await act(async () => void fireEvent.click(save));
    expect(api.editMemory).toHaveBeenCalledWith("spc_a", "mem_1", "Files in May");
    expect(within(record).getByRole("alert").textContent).toBe("That memory was forgotten meanwhile.");
    vi.mocked(api.editMemory).mockResolvedValueOnce(row("mem_1", "Files in May", { edited: "2026-12-22T10:00:00Z" }));
    await act(async () => void fireEvent.click(save));
    expect(within(record).getByRole("status").textContent).toBe("Saved.");
    expect(within(record).queryByRole("alert")).toBeNull();
  });

  it("edits every word of a long memory, not the line, and its line breaks stay", async () => {
    const whole = `The boiler log.\n${"Each morning the gauge was read. ".repeat(12)}\nValve seven sticks.`;
    words = { mem_1: whole };
    const record = await openFact("#projects/spc_a/memory", row("mem_1", "The boiler log. Each morning…", { space_id: "spc_a" }));
    expect(api.memoryDetail).toHaveBeenCalledWith("spc_a", "mem_1");
    const box = within(record).getByRole("textbox", { name: "Its words" }) as HTMLTextAreaElement;
    expect(box.value).toBe(whole);
    const save = within(record).getByRole("button", { name: "Save the words" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(box, { target: { value: whole.replace("seven", "nine") } });
    vi.mocked(api.editMemory).mockResolvedValue(undefined as never);
    await act(async () => void fireEvent.click(save));
    expect(api.editMemory).toHaveBeenCalledWith("spc_a", "mem_1", whole.replace("seven", "nine"));
    expect(save.disabled).toBe(true);
  });

  it("saves nothing before every word is read, nor when they could not be read", async () => {
    let fail!: (e: unknown) => void;
    vi.mocked(api.memoryDetail).mockImplementationOnce(() => new Promise((_ok, no) => (fail = no)));
    words = { mem_1: "Files in April, on the second Monday." };
    const record = await openFact("#projects/spc_a/memory", row("mem_1", "Files in April", { space_id: "spc_a" }));
    const box = () => within(record).getByRole("textbox", { name: "Its words" }) as HTMLTextAreaElement;
    const save = () => within(record).getByRole("button", { name: "Save the words" }) as HTMLButtonElement;
    expect(box().disabled).toBe(true);
    expect(save().disabled).toBe(true);
    await act(async () => fail(new DaemonError(500, "bad_request", "The database is busy.")));
    expect(within(record).getByRole("alert").textContent).toContain("The database is busy.");
    expect(box().disabled).toBe(true);
    expect(save().disabled).toBe(true);
    await act(async () => void fireEvent.click(within(record).getByRole("button", { name: "Read it again" })));
    expect(box().value).toBe("Files in April, on the second Monday.");
    expect(box().disabled).toBe(false);
    expect(within(record).queryByRole("alert")).toBeNull();
  });

  it("forgets it on a hold and steps back to the list; Forgotten restores it within the day", async () => {
    const fact = row("mem_1", "Files in April", { space_id: "spc_a" });
    const record = await openFact("#projects/spc_a/memory", fact);
    vi.mocked(api.deleteMemory).mockResolvedValue(undefined as never);
    const gone: ForgottenRow = { ...fact, deleted: "2026-12-22T09:00:00Z", restore_until: "2026-12-23T09:00:00Z" };
    remembers([]);
    vi.mocked(api.forgotten).mockResolvedValue([gone]);
    await hold(within(record).getByRole("button", { name: "Hold to forget" }));
    expect(api.deleteMemory).toHaveBeenCalledWith("spc_a", "mem_1", false);
    expect(screen.queryByRole("region", { name: "A fact" })).toBeNull();
    const forgotten = panel("Forgotten");
    expect(within(forgotten).getByText("1 can be restored")).toBeTruthy();
    expect(within(forgotten).getByText("Files in April")).toBeTruthy();
    vi.mocked(api.restoreMemory).mockResolvedValue(undefined as never);
    remembers([fact]);
    vi.mocked(api.forgotten).mockResolvedValue([]);
    vi.mocked(api.tidied).mockResolvedValue({ on: true, days: [] });
    await act(async () => void fireEvent.click(within(forgotten).getByRole("button", { name: "Restore" })));
    expect(api.restoreMemory).toHaveBeenCalledWith("spc_a", "mem_1");
    expect(within(panel("Forgotten")).getByText("Nothing forgotten in the last day.")).toBeTruthy();
    expect(within(panel("Facts")).getByRole("button", { name: /Files in April/ })).toBeTruthy();
  });

  it("offers the exchange a fact came from, off until ticked, and says what stays", async () => {
    exchanges = { mem_1: row("ep_1", "Person: the gate code is 4411", { kind: "episode", space_id: "spc_a" }) };
    const record = await openFact("#projects/spc_a/memory", row("mem_1", "The gate code is 4411", { space_id: "spc_a" }));
    const box = within(record).getByRole("switch", { name: /Forget the exchange it came from too/ });
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(box.textContent).toContain("Person: the gate code is 4411");
    expect(within(record).getByText("The conversation itself stays, and she reads the last part of it. A signed card stays, without the words.")).toBeTruthy();
    fireEvent.click(box);
    vi.mocked(api.deleteMemory).mockResolvedValue(undefined as never);
    await hold(within(record).getByRole("button", { name: "Hold to forget" }));
    expect(api.deleteMemory).toHaveBeenCalledWith("spc_a", "mem_1", true);
  });

  it("offers no exchange where none is kept, and still says what stays", async () => {
    const record = await openFact("#projects/spc_a/memory", row("mem_1", "Told by hand", { space_id: "spc_a" }));
    expect(within(record).queryByRole("switch")).toBeNull();
    expect(within(record).getByText(/The conversation itself stays/)).toBeTruthy();
  });

  it("a restore the daemon refuses says why, and the row stays", async () => {
    const gone: ForgottenRow = { ...row("mem_1", "Files in April"), deleted: "2026-12-22T09:00:00Z", restore_until: "2026-12-23T09:00:00Z" };
    vi.mocked(api.forgotten).mockResolvedValue([gone]);
    vi.mocked(api.restoreMemory).mockRejectedValue(new DaemonError(404, "unknown_ref", "It was swept for good."));
    await open("#projects/core");
    const forgotten = panel("Forgotten");
    await act(async () => void fireEvent.click(within(forgotten).getByRole("button", { name: "Restore" })));
    expect(within(forgotten).getByRole("alert").textContent).toBe("It was swept for good.");
    expect(within(forgotten).getByText("Files in April")).toBeTruthy();
  });

  it("says where it came from and when it was kept", async () => {
    const record = await openFact("#projects/core", row("mem_1", "Pays by card", { by: "device", device: "Studio PC", read: "a scanned invoice" } as Partial<MemoryRow>));
    const fields = [...record.querySelectorAll("dt")].map((d) => d.textContent);
    expect(fields).toEqual(["Where it came from", "Kept", "Read from"]);
    expect(within(record).getByText(/from Studio PC/)).toBeTruthy();
    expect(within(record).getByText("a scanned invoice")).toBeTruthy();
  });

  it("moves a core fact back into a project picked by name, and offers no make-core there", async () => {
    const record = await openFact("#projects/core", row("mem_1", "Pays by card"));
    expect(within(record).queryByRole("button", { name: "Make it core" })).toBeNull();
    const to = within(record).getByRole("combobox", { name: "Back into a project" }) as HTMLSelectElement;
    expect([...to.options].map((o) => o.textContent)).toEqual(["Taxes", "Garden"]);
    fireEvent.change(to, { target: { value: "spc_b" } });
    vi.mocked(api.moveMemory).mockResolvedValue(undefined as never);
    await act(async () => void fireEvent.click(within(record).getByRole("button", { name: "Move it" })));
    expect(api.moveMemory).toHaveBeenCalledWith("mem_1", "spc_b");
    expect(screen.queryByRole("region", { name: "A fact" })).toBeNull();
  });

  it("offers no closed project to move a core fact into, and no move when every one is closed", async () => {
    const taken = { ...A, phase: "closed" as const };
    let record = await openFact("#projects/core", row("mem_1", "Pays by card"), { spaces: [taken, B] });
    const to = within(record).getByRole("combobox", { name: "Back into a project" }) as HTMLSelectElement;
    expect([...to.options].map((x) => x.textContent)).toEqual(["Garden"]);
    expect(to.value).toBe("spc_b");
    cleanup();
    record = await openFact("#projects/core", row("mem_1", "Pays by card"), { spaces: [taken] });
    expect(within(record).queryByRole("combobox", { name: "Back into a project" })).toBeNull();
  });

  it("a project's fact made core is asked of the daemon once, and a refusal keeps the record open", async () => {
    const record = await openFact("#projects/spc_a/memory", row("mem_1", "Files in April", { space_id: "spc_a" }));
    expect(within(record).queryByRole("combobox", { name: "Back into a project" })).toBeNull();
    vi.mocked(api.makeCore).mockRejectedValueOnce(new DaemonError(409, "bad_request", "Core already holds these words."));
    await act(async () => void fireEvent.click(within(record).getByRole("button", { name: "Make it core" })));
    expect(api.makeCore).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole("region", { name: "A fact" })).getByRole("alert").textContent).toBe("Core already holds these words.");
  });

  it("an exchange can be changed and forgotten but not made core", async () => {
    vi.mocked(api.memory).mockImplementation(async (_ref, kind) => (kind === "episode" ? page([row("ep_1", "Talked about the move", { kind: "episode", space_id: "spc_a" })]) : page([])));
    await open("#projects/spc_a/memory");
    await act(async () => void fireEvent.click(within(panel("Exchanges")).getByRole("button", { name: /Talked about the move/ })));
    const record = screen.getByRole("region", { name: "An exchange" });
    expect(within(record).getByRole("button", { name: "Hold to forget" })).toBeTruthy();
    expect(within(record).queryByRole("button", { name: "Make it core" })).toBeNull();
  });
});

describe("what she always holds to", () => {
  /** The daemon's page of facts with what stands and the room it takes. */
  const holds = (facts: MemoryRow[], standing: MemoryRow[], used = 40) => {
    remembers(facts);
    vi.mocked(api.memory).mockImplementation(async (_ref, kind) => (kind === "fact" ? { ...page(facts), standing, room: { used, of: 2000 } } : page([])));
  };
  const pinned = (list: string) => within(panel(list)).getByRole("button", { name: "Always hold to this" });

  it("stands first, core's too, with the room left; with nothing in it, one sentence says what to say to her", async () => {
    holds([], []);
    await open("#projects/spc_a/memory");
    expect(within(panel("What she always holds to")).getByText(/^Nothing yet\. Tell her “Never before ten, from now on”/)).toBeTruthy();
    cleanup();
    resetShell();
    holds([row("mem_1", "Never before ten.", { space_id: "spc_a", always: true })], [row("mem_1", "Never before ten.", { space_id: "spc_a", always: true }), row("mem_2", "Metric units.", { always: true })], 1960);
    await open("#projects/spc_a/memory");
    const always = panel("What she always holds to");
    expect(document.querySelector(".lm-panel")).toBe(always);
    expect(within(always).getByText("room for 40 more characters")).toBeTruthy();
    expect(within(always).getByRole("button", { name: /Never before ten/ }).textContent).not.toContain("in every project");
    expect(within(always).getByRole("button", { name: /Metric units/ }).textContent).toContain("in every project");
  });

  it("a press on the pin asks the daemon where the fact is kept, takes it off again, and a refusal is said", async () => {
    const core = row("mem_2", "Metric units.", { always: true });
    holds([row("mem_1", "Never before ten.", { space_id: "spc_a" })], [core]);
    vi.mocked(api.holdMemory).mockResolvedValue(core);
    await open("#projects/spc_a/memory");
    expect(pinned("Facts").getAttribute("aria-pressed")).toBe("false");
    await act(async () => void fireEvent.click(pinned("Facts")));
    expect(api.holdMemory).toHaveBeenLastCalledWith("spc_a", "mem_1", true);
    expect(pinned("What she always holds to").getAttribute("aria-pressed")).toBe("true");
    await act(async () => void fireEvent.click(pinned("What she always holds to")));
    expect(api.holdMemory).toHaveBeenLastCalledWith("", "mem_2", false);
    vi.mocked(api.holdMemory).mockRejectedValue(new DaemonError(400, "bad_request", "There is no room for it."));
    await act(async () => void fireEvent.click(pinned("Facts")));
    expect(within(panel("What she always holds to")).getByText("There is no room for it.")).toBeTruthy();
  });

  it("says so when longer words left a pinned fact no room, and is quiet when they did not", async () => {
    const wish = row("mem_1", "Never before ten.", { always: true });
    holds([wish], [wish]);
    vi.mocked(api.editMemory).mockResolvedValue(row("mem_1", "Longer."));
    await open("#projects/core");
    await act(async () => void fireEvent.click(within(panel("Facts")).getByRole("button", { name: /Never before ten/ })));
    fireEvent.change(await screen.findByDisplayValue("Never before ten."), { target: { value: "Longer." } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save the words" })));
    expect(screen.getByText("There was no room for it among what she always holds to, so it is a plain fact now.")).toBeTruthy();
  });

  it("a fact that took another's place says quietly what held before, and until when", async () => {
    holds([row("mem_1", "The party is on 28 January.", { was: { line: "21 January", since: "2026-12-01T10:00:00Z", until: "2026-12-28T10:00:00Z" } })], []);
    await open("#projects/core");
    expect(within(panel("Facts")).getByRole("button", { name: /The party/ }).textContent).toMatch(/was “21 January” until .*28/);
  });
});

describe("what reaches where", () => {
  it("core lists what paired computers hold otherwise: their words, a forgotten one, a changed one", async () => {
    vi.mocked(api.memoryConflicts).mockResolvedValue({
      total: 3,
      conflicts: [
        { id: "mem_1", peer_id: "dev_1", kind: "fact", created: "2026-12-20T10:00:00Z", filed: "2026-12-21T10:00:00Z", ours: "Pays by card", theirs: "Pays in cash" },
        { id: "mem_2", peer_id: "dev_1", kind: "fact", created: "2026-12-20T10:00:00Z", filed: "2026-12-21T10:00:00Z", ours: "Files in April", withdrawn: "deleted" },
        { id: "mem_3", peer_id: "dev_2", kind: "fact", created: "2026-12-20T10:00:00Z", filed: "2026-12-21T10:00:00Z", ours: "Lives in Lyon", withdrawn: "corrected" },
      ],
    });
    await open("#projects/core");
    const held = panel("Held otherwise elsewhere");
    const lines = [...held.querySelectorAll("li")].map((li) => li.textContent);
    expect(lines).toEqual(["Pays by cardanother computer has: Pays in cash", "Files in Aprilanother computer forgot it", "Lives in Lyonanother computer changed its words"]);
    expect(screen.queryByRole("region", { name: "Core's facts reach this project" })).toBeNull();
  });

  it("a daemon without its pairing layer reads as no conflicts; another refusal says why with a retry", async () => {
    vi.mocked(api.memoryConflicts).mockRejectedValueOnce(new DaemonError(404, "unknown_ref", "Not found"));
    await open("#projects/core");
    expect(within(panel("Held otherwise elsewhere")).getByText("No paired computer holds any of these otherwise.")).toBeTruthy();
    cleanup();
    vi.mocked(api.memoryConflicts).mockRejectedValueOnce(new DaemonError(500, "bad_request", "The pairing layer stopped."));
    await open("#projects/core");
    const held = panel("Held otherwise elsewhere");
    expect(within(held).getByRole("alert").textContent).toContain("The pairing layer stopped.");
    await act(async () => void fireEvent.click(within(held).getByRole("button", { name: "Try again" })));
    expect(within(panel("Held otherwise elsewhere")).queryByRole("alert")).toBeNull();
  });

  it("a project says whether core's facts reach it, and the switch asks the daemon, then reads the projects again", async () => {
    await open("#projects/spc_a/memory");
    expect(screen.queryByRole("region", { name: "Held otherwise elsewhere" })).toBeNull();
    const recall = panel("Core's facts reach this project");
    const sw = within(recall).getByRole("switch");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    vi.mocked(api.setCoreRecall).mockResolvedValue(undefined as never);
    vi.mocked(api.spaces).mockResolvedValue([space({ core_recall: false }), B]);
    await act(async () => void fireEvent.click(sw));
    expect(api.setCoreRecall).toHaveBeenCalledWith("spc_a", false);
    expect(api.spaces).toHaveBeenCalled();
    expect(within(panel("Core's facts reach this project")).getByRole("switch").getAttribute("aria-checked")).toBe("false");
    expect(within(panel("Core's facts reach this project")).getByText("Kept out: only this project's own memory")).toBeTruthy();
    vi.mocked(api.setCoreRecall).mockRejectedValueOnce(new DaemonError(409, "bad_request", "A closed project changes nothing."));
    await act(async () => void fireEvent.click(within(panel("Core's facts reach this project")).getByRole("switch")));
    expect(within(panel("Core's facts reach this project")).getByRole("alert").textContent).toBe("A closed project changes nothing.");
  });
});

describe("what she tidied by herself", () => {
  const exchange = { id: "ep_9", line: "What do I cook? Ben is vegan since March.", created: "2026-12-20T10:00:00Z" };
  const DAYS: TidiedPage["days"] = [
    {
      day: "2026-12-21",
      lines: [
        { id: "tidy_1", what: "kept", line: "Ben is vegan since March", said: exchange },
        { id: "tidy_2", what: "changed", was: "The dentist is on Tuesday", line: "The dentist is on Friday", said: exchange },
        { id: "tidy_3", what: "joined", was: "Ana does the taxes", line: "Ana, the accountant, does the taxes" },
      ],
    },
  ];
  const lines = () => within(panel("What I tidied"));

  it("lists each day with where every line was said, and how far the older talk is read", async () => {
    vi.mocked(api.tidied).mockResolvedValue({ on: true, days: DAYS, older: { read: 48, of: 300 } });
    await open("#projects/spc_a/memory");
    expect(api.tidied).toHaveBeenCalledWith("spc_a");
    const all = panel("What I tidied").textContent ?? "";
    expect(all).toContain("Kept: Ben is vegan since March");
    expect(all).toMatch(/You said on .*: What do I cook\? Ben is vegan since March\./);
    expect(all).toContain("Was: The dentist is on Tuesday; now: The dentist is on Friday");
    expect(all).toContain("Joined: Ana, the accountant, does the taxes");
    expect(all).toContain("48 of 300");
  });

  it("takes one line back and reads again, and says why when it cannot", async () => {
    vi.mocked(api.tidied).mockResolvedValue({ on: true, days: DAYS });
    vi.mocked(api.undoTidied).mockResolvedValue({ undone: 1, stayed: 0 });
    await open("#projects/spc_a/memory");
    const undo = lines().getAllByRole("button", { name: "Undo" });
    const facts = vi.mocked(api.memory).mock.calls.length;
    vi.mocked(api.tidied).mockResolvedValue({ on: true, days: [{ day: "2026-12-21", lines: [{ ...DAYS[0]!.lines[0]!, undone: true }] }] });
    await act(async () => void fireEvent.click(undo[0]!));
    expect(api.undoTidied).toHaveBeenCalledWith("spc_a", "tidy_1");
    expect(vi.mocked(api.memory).mock.calls.length).toBeGreaterThan(facts);
    expect(lines().getByRole("status").textContent).toBe("Taken back.");
    expect(lines().queryByRole("button", { name: /Undo/ })).toBeNull();
  });

  it("takes a whole day back and says what changed since", async () => {
    vi.mocked(api.tidied).mockResolvedValue({ on: true, days: DAYS });
    vi.mocked(api.undoTidiedDay).mockResolvedValue({ undone: 2, stayed: 1 });
    await open("#projects/spc_a/memory");
    await act(async () => void fireEvent.click(lines().getByRole("button", { name: "Undo this day" })));
    expect(api.undoTidiedDay).toHaveBeenCalledWith("spc_a", "2026-12-21");
    expect(lines().getByText("1 line changed since, so it stays as it is.")).toBeTruthy();
    vi.mocked(api.undoTidied).mockRejectedValue(new DaemonError(409, "bad_request", "This changed since she kept it"));
    await act(async () => void fireEvent.click(lines().getAllByRole("button", { name: "Undo" })[1]!));
    expect(lines().getByText(/This changed since/)).toBeTruthy();
  });

  it("says what will stand there, and when it is switched off", async () => {
    await open("#projects/core");
    expect(lines().getByText(/Once a day, when you have been away/)).toBeTruthy();
    cleanup();
    vi.mocked(api.tidied).mockResolvedValue({ on: false, days: [] });
    await open("#projects/core");
    expect(lines().getByText(/switched off/)).toBeTruthy();
  });
});
