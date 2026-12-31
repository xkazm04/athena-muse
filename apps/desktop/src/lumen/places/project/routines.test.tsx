// What Athena does on her own, on a project's page (ADR 0099): the routines the daemon generated for the
// simulated music channel (scripts/routines_fixture.py), each run in words with its note as given and its
// spend as an estimate; Pause and Resume; the page an inbox reads asked in place; a refusal on its row; a
// signed-out run's sign-in; the last runs one layer down; a refusal with a retry; and a `routine` event
// changing one row in place. Run now and a failed run are in places.test.tsx.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { Routine, RoutineRun, Site, SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { useLocalPrefs } from "../../prefs";
import { resetShell, useLayers } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import routinesFixture from "./routines.fixture.json";
import { asleepLine, runLine } from "./routineWords";
import { panel } from "../../../testing/hands";
import { tidy } from "../../../testing/tidy";
import { openShell } from "../../../testing/shell";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

// --- the daemon's own routines, generated through the real host (simulated) ---

const FIXTURE = routinesFixture as unknown as { routines: { routines: Routine[] }; runs: Record<string, { runs: RoutineRun[] }> };
const ROUTINES = FIXTURE.routines.routines;
const SID = ROUTINES[0]!.space_id;
const byKind = (kind: Routine["kind"]) => ROUTINES.find((r) => r.kind === kind)!;
/** Twelve minutes after the fixture's runs, as the preview's states were read. */
const NOW = new Date("2026-11-01T16:24:25Z");

const music: SpaceSummary = {
  id: SID,
  name: "Music channel (simulated)",
  brief: "",
  apps: [],
  hue: 210,
  created: "2026-10-26T10:00:00Z",
  updated: "2026-10-26T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
};

async function open(routines: Routine[] = structuredClone(ROUTINES)) {
  vi.mocked(api.spaceRoutines).mockResolvedValue(routines);
  await openShell(`#projects/${SID}`, { spaces: [music] });
}

const routinesPanel = () => panel("What Athena does on her own");
const rows = () => [...document.querySelectorAll<HTMLElement>(".lm-pl-routine")];
const rowOf = (name: string) => rows().find((li) => li.querySelector("b")?.textContent === name)!;
const lastOf = (row: HTMLElement) => row.querySelector(".lm-pl-routine__last p")!.textContent;
const nextOf = (row: HTMLElement) => row.querySelector(".lm-pl-routine__what small")!.textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.retention).mockResolvedValue({ space_id: SID, kept: [], stopped: [], elsewhere: "", erase: "Erasing it removes its memory." });
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
  vi.mocked(api.routineRuns).mockImplementation(async (id) => FIXTURE.runs[id]?.runs ?? []);
});

tidy();

describe("what Athena does on her own, on a project's page", () => {
  it("draws one row per routine the daemon generated: its last run in words, its note as given, its spend as an estimate, and when it runs next", async () => {
    await open();
    expect(api.spaceRoutines).toHaveBeenCalledWith(SID);
    expect(rows().map((r) => r.querySelector("b")!.textContent)).toEqual(ROUTINES.map((r) => r.name));
    const watch = rowOf(byKind("watch").name);
    const inbox = rowOf(byKind("inbox").name);
    const stats = rowOf(byKind("stats").name);
    const outreach = rowOf(byKind("outreach").name);
    // partial at its spending limit: what it spent (0.30) is at least what it may (0.25), both the daemon's
    expect(lastOf(watch)).toBe("12 minutes ago · stopped at its spending limit: 4 creators to read, found 0, kept 0 · $0.30 est.");
    expect(within(watch).getByText("It stopped at its spending limit of $0.25 (est.).")).toBeTruthy();
    expect(lastOf(stats)).toBe("12 minutes ago · ran: found 2, kept 2 · under $0.01 est.");
    expect(within(stats).getByText("Read 2 figures.")).toBeTruthy();
    // no price given: no spend shown, never "$0.00"
    expect(lastOf(inbox)).toBe("12 minutes ago · skipped: nothing to do");
    expect(within(inbox).getByText("set the mailbox address")).toBeTruthy();
    // when it runs next, from the daemon's next_at only
    expect(nextOf(watch)).toBe("Next in 6 hours");
    expect(nextOf(inbox)).toBe("Paused");
    expect(nextOf(outreach)).toBe("Next any moment");
    expect(rows().map((r) => r.dataset.tone)).toEqual(["warn", "quiet", "ok", "quiet"]);
    expect(routinesPanel().querySelector(".lm-ph")!.textContent).toContain("3 of 4 on · 2 need you");
  });

  it("says each reason and outcome its own way", () => {
    const base = byKind("inbox");
    const run = (over: Partial<RoutineRun>): RoutineRun => ({ id: "run_x", routine_id: base.id, started: NOW.toISOString(), outcome: "skipped", found: 0, kept: 0, cards: 0, ...over });
    const said = (routine: Routine, over: Partial<RoutineRun>) => runLine(routine, run(over));
    expect(said(base, { reason: "no_browser" })).toBe("skipped: her browser is closed");
    expect(said(base, { reason: "live_turn" })).toBe("skipped: you were talking with her");
    expect(said(base, { reason: "signed_out" })).toBe("skipped: sign in to the mailbox again");
    expect(said(byKind("stats"), { reason: "signed_out" })).toBe("skipped: sign in to the analytics page again");
    expect(said(byKind("outreach"), { reason: "signed_out" })).toBe("skipped: sign in again");
    expect(said(base, { reason: "no_twin" })).toBe("skipped: no twin set up for this project");
    expect(said(base, { reason: "running" })).toBe("skipped: it was already running");
    expect(said(base, { reason: "paused" })).toBe("skipped: it is paused");
    expect(said(base, { reason: "no_engine" })).toBe("skipped: Athena has no engine to think with");
    expect(said(byKind("watch"), { outcome: "partial", of: 4, found: 3, kept: 1, cards: 1, spent_usd: 0.1 })).toBe(
      "stopped part way: 4 creators to read, found 3, kept 1, 1 draft for you",
    );
    expect(said(base, { outcome: "ran", found: 3, kept: 1, cards: 2 })).toBe("ran: found 3, kept 1, 2 drafts for you");
    expect(said(base, { outcome: "failed" })).toBe("did not finish");
  });

  it("says for a day what it missed while the computer slept, and whether it was checked again", async () => {
    const at = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
    const base = byKind("stats");
    const missed = (until: number, why: "slept" | "stopped" = "slept", n = 3): Routine => ({ ...base, asleep: { since: at(until + 6), until: at(until), why, missed: n } });
    const when = (r: Routine) => new Intl.DateTimeFormat("en", { weekday: "short", hour: "2-digit", minute: "2-digit" }).formatRange(new Date(r.asleep!.since), new Date(r.asleep!.until));
    expect(asleepLine(base, NOW)).toBe("");
    const checked = missed(1); // its last run was twelve minutes ago
    expect(asleepLine(checked, NOW)).toBe(`The computer slept ${when(checked)}: 3 runs missed, checked again since`);
    const not = { ...missed(0.1, "stopped", 1) };
    expect(asleepLine(not, NOW)).toBe(`Athena was closed ${when(not)}: 1 run missed`);
    const refused = { ...checked, last_run: { ...base.last_run!, outcome: "skipped" as const } };
    expect(asleepLine(refused, NOW)).not.toContain("checked");
    expect(asleepLine(missed(24), NOW)).toBe("");

    await open([checked, byKind("watch")]);
    expect(within(rowOf(base.name)).getByText(/^The computer slept .*checked again since$/)).toBeTruthy();
    expect(screen.getAllByText(/The computer slept/)).toHaveLength(1);
  });

  it("Pause and Resume send the routine's new state, and the daemon's answer replaces the row", async () => {
    const watch = byKind("watch");
    const inbox = byKind("inbox");
    vi.mocked(api.changeRoutine).mockImplementation(async (id, body) => ({ ...ROUTINES.find((r) => r.id === id)!, ...body }) as Routine);
    await open();
    await act(async () => void fireEvent.click(within(rowOf(watch.name)).getByRole("button", { name: "Pause" })));
    expect(api.changeRoutine).toHaveBeenLastCalledWith(watch.id, { state: "paused" });
    expect(rowOf(watch.name).dataset.state).toBe("paused");
    expect(nextOf(rowOf(watch.name))).toBe("Paused");
    expect(within(rowOf(watch.name)).getByRole("button", { name: "Resume" })).toBeTruthy();
    await act(async () => void fireEvent.click(within(rowOf(inbox.name)).getByRole("button", { name: "Resume" })));
    expect(api.changeRoutine).toHaveBeenLastCalledWith(inbox.id, { state: "on" });
    expect(rowOf(inbox.name).dataset.state).toBe("on");
  });

  it("asks an inbox without its page for the mailbox address in place and sends it; a routine with its page is not asked", async () => {
    const inbox = byKind("inbox");
    vi.mocked(api.changeRoutine).mockResolvedValue({ ...inbox, url: "https://mail.example.test/inbox" });
    await open();
    expect(screen.getAllByRole("textbox", { name: /Mailbox address|Analytics page/ })).toHaveLength(1);
    const field = within(rowOf(inbox.name)).getByRole("textbox", { name: "Mailbox address" });
    fireEvent.change(field, { target: { value: " https://mail.example.test/inbox " } });
    await act(async () => void fireEvent.click(within(rowOf(inbox.name)).getByRole("button", { name: "Keep" })));
    expect(api.changeRoutine).toHaveBeenCalledWith(inbox.id, { url: "https://mail.example.test/inbox" });
    // kept: the daemon's routine has its page now, so nothing is asked any more
    expect(within(rowOf(inbox.name)).queryByRole("textbox")).toBeNull();
    cleanup();
    await open([{ ...byKind("stats"), url: undefined }]);
    expect(screen.getByRole("textbox", { name: "Analytics page" })).toBeTruthy();
  });

  it("a refusal stays on its row and says why, in the daemon's words", async () => {
    const inbox = byKind("inbox");
    vi.mocked(api.changeRoutine).mockRejectedValue(new DaemonError(400, "bad_request", "a routine's page is a web address starting with http:// or https://"));
    await open();
    fireEvent.change(within(rowOf(inbox.name)).getByRole("textbox", { name: "Mailbox address" }), { target: { value: "ftp://mail.example.test/inbox" } });
    await act(async () => void fireEvent.click(within(rowOf(inbox.name)).getByRole("button", { name: "Keep" })));
    expect(within(rowOf(inbox.name)).getByRole("alert").textContent).toBe("a routine's page is a web address starting with http:// or https://");
    expect(within(rowOf(byKind("watch").name)).queryByRole("alert")).toBeNull();
    await act(async () => void fireEvent.click(within(rowOf(byKind("watch").name)).getByRole("button", { name: "Pause" })));
    expect(within(rowOf(byKind("watch").name)).getByRole("alert").textContent).toBe("a routine's page is a web address starting with http:// or https://");
  });

  it("a signed-out run says where to sign in and opens the project's sites, where the sign-in is", async () => {
    const inbox = byKind("inbox");
    const signedOut: Routine = { ...inbox, url: "https://mail.example.test/inbox", last_run: { ...inbox.last_run!, reason: "signed_out", note: "The mailbox showed its sign-in page." } };
    const site: Site = { origin: "https://mail.example.test", label: "Business mail", probe_url: "https://mail.example.test/inbox", access: "signed_out", blocks: ["Read the mailbox for replies"] };
    vi.mocked(api.spaceSites).mockResolvedValue([site]);
    await open([signedOut]);
    const row = rowOf(inbox.name);
    expect(lastOf(row)).toBe("12 minutes ago · skipped: sign in to the mailbox again");
    expect(row.dataset.tone).toBe("warn");
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Sign in again" })));
    expect(useLayers.getState().focused).toBe("sites");
    const sites = panel("Sites");
    expect(sites.hasAttribute("data-focus")).toBe(true);
    expect(within(sites).getByText("This blocks: Read the mailbox for replies")).toBeTruthy();
    expect(within(sites).getByRole("button", { name: "Sign in again" })).toBeTruthy();
  });

  it("a run with no engine says where one is chosen", async () => {
    const inbox = byKind("inbox");
    await open([{ ...inbox, url: "https://mail.example.test/inbox", last_run: { ...inbox.last_run!, reason: "no_engine", note: "" } }]);
    await act(async () => void fireEvent.click(within(rowOf(inbox.name)).getByRole("button", { name: "Choose an engine" })));
    expect(useMain.getState().route).toEqual({ view: "settings", item: "engine" });
  });

  it("its last runs are one layer down, read from the daemon when opened", async () => {
    const stats = byKind("stats");
    await open();
    await act(async () => void fireEvent.click(within(routinesPanel()).getByRole("button", { name: "Open What Athena does on her own" })));
    const column = screen.getByRole("complementary", { name: "About What Athena does on her own" });
    expect(within(column).getByText("Each routine runs at its own pace, within its spending limit. Open one for its last runs.")).toBeTruthy();
    await act(async () => void fireEvent.click(within(column).getByRole("button", { name: new RegExp(stats.name) })));
    expect(api.routineRuns).toHaveBeenCalledWith(stats.id);
    const record = screen.getByRole("region", { name: stats.name });
    const lines = [...record.querySelectorAll("li")].map((li) => li.firstChild!.textContent);
    expect(lines).toEqual(["ran: found 2, kept 2", "skipped: her browser is closed"]);
    expect(within(record).getByText("Read 2 figures.")).toBeTruthy();
    expect(within(record).getByText("Her browser is not open.")).toBeTruthy();
  });

  it("its last runs that could not be read say why, and read again on Try again", async () => {
    const stats = byKind("stats");
    vi.mocked(api.routineRuns).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open();
    await act(async () => void fireEvent.click(within(routinesPanel()).getByRole("button", { name: "Open What Athena does on her own" })));
    const column = screen.getByRole("complementary", { name: "About What Athena does on her own" });
    await act(async () => void fireEvent.click(within(column).getByRole("button", { name: new RegExp(stats.name) })));
    const record = screen.getByRole("region", { name: stats.name });
    expect(within(record).getByRole("alert").textContent).toContain("not reachable");
    await act(async () => void fireEvent.click(within(record).getByRole("button", { name: "Try again" })));
    expect(api.routineRuns).toHaveBeenCalledTimes(2);
    expect(within(record).getByText("Read 2 figures.")).toBeTruthy();
  });

  it("says it reads, then a refusal with a retry that reads again; a project without routines says so plainly", async () => {
    vi.mocked(api.spaceRoutines).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await openShell(`#projects/${SID}`, { spaces: [music] });
    expect(within(routinesPanel()).getByRole("alert").textContent).toContain("not reachable");
    vi.mocked(api.spaceRoutines).mockResolvedValue(structuredClone(ROUTINES));
    await act(async () => void fireEvent.click(within(routinesPanel()).getByRole("button", { name: "Try again" })));
    expect(rows()).toHaveLength(ROUTINES.length);
    cleanup();
    await open([]);
    expect(within(routinesPanel()).getByText("Athena does nothing here on her own. A build-up sets it up, or you add a schedule.")).toBeTruthy();
    expect(rows()).toHaveLength(0);
  });

  it("a routine event changes that one row in place: nothing is read again, the others stay as they were", async () => {
    await open();
    const before = rows();
    const stats = byKind("stats");
    const ran: Routine = { ...stats, last_run: { ...stats.last_run!, id: "run_after", found: 5, kept: 5, note: "Read 5 figures." } };
    await act(async () => useMain.getState().handleEvent({ type: "routine", space_id: SID, routine: ran }));
    expect(api.spaceRoutines).toHaveBeenCalledTimes(1);
    const after = rows();
    expect(after).toHaveLength(before.length);
    after.forEach((r, i) => expect(r).toBe(before[i]));
    expect(lastOf(rowOf(stats.name))).toBe("12 minutes ago · ran: found 5, kept 5 · under $0.01 est.");
    expect(within(rowOf(stats.name)).getByText("Read 5 figures.")).toBeTruthy();
    expect(lastOf(rowOf(byKind("watch").name))).toMatch(/stopped at its spending limit/);
    // another project's routine changes nothing here
    await act(async () => useMain.getState().handleEvent({ type: "routine", space_id: "spc_other", routine: { ...ran, space_id: "spc_other", last_run: { ...ran.last_run!, found: 9 } } }));
    expect(lastOf(rowOf(stats.name))).toContain("found 5, kept 5");
  });

  it("never says the words the screen does not use, at either layer", async () => {
    const banned = /\b(records?|cadences?|ceilings?|skip reasons?|mcp|fixtures?|models?|prompts?|nodes?|slots?|hands|bindings?|specs?|kinds?)\b/i;
    await open();
    expect(routinesPanel().textContent!.match(banned)?.[0]).toBeUndefined();
    await act(async () => void fireEvent.click(within(routinesPanel()).getByRole("button", { name: "Open What Athena does on her own" })));
    const column = screen.getByRole("complementary", { name: "About What Athena does on her own" });
    await act(async () => void fireEvent.click(within(column).getByRole("button", { name: new RegExp(byKind("watch").name) })));
    expect(routinesPanel().textContent!.match(banned)?.[0]).toBeUndefined();
  });
});
