// A project's own page, past its routines, apps and agents (ADR 0099): its brief with its counter, saved
// on leaving and a refusal said beside it; Work here; its draft and what waits on the person; its memory's
// counts, the door to its memory, core's facts as a switch and whether she may read it when they talk outside
// it as another; erasing it on a hold (what goes, in the
// daemon's words, one layer up), then every project; and its sites (ADR 0014): signed in or checking,
// signed out with what it blocks and a sign-in through her browser that is looked at when that tab moves
// on, a look followed live, a site that could not be checked, and a read refused with a retry. The name
// saved on blur, a busy project not erased and a missing project are in places.test.tsx.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { Site, SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { space } from "../testing/spaces";
import { hold, panel } from "../../../testing/hands";
import { tidy } from "../../../testing/tidy";
import { openShell, type MainState } from "../../../testing/shell";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/notify");
vi.mock("../../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const B = space({ id: "spc_b", name: "Garden", brief: "" });

const CLUB = "https://billing.sunbeam-club.example";
const SCHOOL = "https://portal.maple-school.example";
const site = (over: Partial<Site> = {}): Site => ({
  origin: CLUB,
  label: "The club's billing page",
  probe_url: `${CLUB}/account`,
  access: "signed_in",
  blocks: ["Club invoice check"],
  checked_at: "2026-12-21T10:00:00Z",
  ...over,
});

async function open(spaces: SpaceSummary[] = [space(), B], over: MainState = {}) {
  await openShell(`#projects/${spaces[0]!.id}`, { spaces, ...over });
}

const siteRows = () => [...panel("Sites").querySelectorAll<HTMLElement>(".lm-pl-site")];
const stateOf = (row: HTMLElement) => row.querySelector(".lm-pl-state")!.textContent;

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.retention).mockResolvedValue({
    space_id: "spc_a",
    kept: [
      { what: "Facts", count: 3, kept: "Until you forget one" },
      { what: "Exchanges", count: 2, kept: "90 days" },
    ],
    stopped: [],
    elsewhere: "A copy of its facts is on Studio PC, which erases it too.",
    erase: "Erasing Taxes removes 3 facts, 2 exchanges and its conversation. Chores are not affected.",
  });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
  // the memory place, which "Open its memory" opens
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.forgotten).mockResolvedValue([]);
  vi.mocked(api.memoryConflicts).mockResolvedValue({ conflicts: [], total: 0 } as never);
});

tidy();

describe("its name and brief", () => {
  it("edits the brief with its counter, saves it on leaving the field, and says so", async () => {
    vi.mocked(api.updateSpace).mockResolvedValue(space({ brief: "File by May" }));
    await open();
    const about = panel("Name and brief");
    const brief = within(about).getByRole("textbox", { name: /^Brief/ }) as HTMLTextAreaElement;
    const counter = () => brief.parentElement!.querySelector("small")!.textContent;
    expect(counter()).toBe("Athena reads this every time she works in this project · 22 of 1,600");
    expect(brief.maxLength).toBe(1600);
    fireEvent.focus(brief);
    fireEvent.change(brief, { target: { value: "File by May" } });
    expect(counter()).toBe("Athena reads this every time she works in this project · 11 of 1,600");
    expect(api.updateSpace).not.toHaveBeenCalled();
    await act(async () => void fireEvent.blur(brief));
    expect(api.updateSpace).toHaveBeenLastCalledWith("spc_a", { brief: "File by May" });
    expect(within(about).getByText("Brief saved")).toBeTruthy();
    // left unchanged, nothing is sent
    fireEvent.focus(brief);
    await act(async () => void fireEvent.blur(brief));
    expect(api.updateSpace).toHaveBeenCalledTimes(1);
  });

  it("a refused save says why beside the fields, in the daemon's words", async () => {
    vi.mocked(api.updateSpace).mockRejectedValue(new DaemonError(409, "bad_request", "A project by that name exists."));
    await open();
    const about = panel("Name and brief");
    const name = within(about).getByRole("textbox", { name: "Name" });
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "Garden" } });
    await act(async () => void fireEvent.blur(name));
    expect(within(about).getByRole("alert").textContent).toBe("A project by that name exists.");
    expect(within(about).queryByText("Name saved")).toBeNull();
  });

  it("offers Work here when the project is not active, and says so once it is", async () => {
    await open();
    const about = panel("Name and brief");
    await act(async () => void fireEvent.click(within(about).getByRole("button", { name: "Work here" })));
    expect(api.setActiveSpace).toHaveBeenCalledWith("spc_a");
    expect(within(about).getByText("Athena is working in this project")).toBeTruthy();
    expect(within(about).queryByRole("button", { name: "Work here" })).toBeNull();
  });

  it("marks an open draft, and says what waits on the person here", async () => {
    await open([space({ draft: { id: "drf_1", step: "author", job: "running" }, pending: { total: 2, cards: 2, drafts: 0, unknown: 0 } as never }), B]);
    const about = panel("Name and brief");
    expect(about.querySelector(".lm-ph .lm-tag")!.textContent).toBe("Draft open");
    expect(within(about).getByText("2 wait on you")).toBeTruthy();
    cleanup();
    await open();
    expect(panel("Name and brief").querySelector(".lm-ph .lm-tag")).toBeNull();
  });

  it("its draft mark follows a draft_job event: the projects are read again", async () => {
    await open([space({ draft: { id: "drf_1", step: "author", job: "running" } }), B]);
    expect(panel("Name and brief").querySelector(".lm-ph .lm-tag")!.textContent).toBe("Draft open");
    vi.mocked(api.spaces).mockResolvedValue([space(), B]);
    await act(async () => useMain.getState().handleEvent({ type: "draft_job", draft_id: "drf_1", job: { id: "job_1", state: "done" } } as never));
    expect(api.spaces).toHaveBeenCalled();
    expect(panel("Name and brief").querySelector(".lm-ph .lm-tag")).toBeNull();
  });
});

describe("what she keeps here", () => {
  it("counts its memory, opens it, and keeps core's facts out with a switch", async () => {
    vi.mocked(api.setCoreRecall).mockResolvedValue(undefined as never);
    vi.mocked(api.spaces).mockResolvedValue([space({ core_recall: false }), B]);
    await open();
    const memory = panel("Memory");
    expect(memory.querySelector(".lm-pl-figrow p")!.textContent).toBe("3 facts · 2 exchanges");
    const recall = within(memory).getByRole("switch", { name: /^Core's facts reach this project/ });
    expect(recall.getAttribute("aria-checked")).toBe("true");
    expect(recall.textContent).toContain("A core fact comes in when what you say here matches it");
    await act(async () => void fireEvent.click(recall));
    expect(api.setCoreRecall).toHaveBeenCalledWith("spc_a", false);
    expect(api.spaces).toHaveBeenCalled();
    const after = within(panel("Memory")).getByRole("switch", { name: /^Core's facts reach this project/ });
    expect(after.getAttribute("aria-checked")).toBe("false");
    expect(after.textContent).toContain("Kept out: only this project's own memory");
    await act(async () => void fireEvent.click(within(panel("Memory")).getByRole("button", { name: "Open its memory" })));
    expect(useMain.getState().route).toEqual({ view: "memory", id: "spc_a" });
  });

  it("a refused switch says why and keeps what was", async () => {
    vi.mocked(api.setCoreRecall).mockRejectedValue(new DaemonError(503, "bad_request", "Athena's background service is not reachable"));
    await open();
    const memory = panel("Memory");
    await act(async () => void fireEvent.click(within(memory).getByRole("switch", { name: /^Core's facts reach this project/ })));
    expect(within(memory).getByRole("alert").textContent).toBe("Athena's background service is not reachable");
    expect(within(memory).getByRole("switch", { name: /^Core's facts reach this project/ }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("whether she may read it when they talk outside it", () => {
  const sight = () => within(panel("Memory")).getByRole("switch", { name: /^Athena may read this project when you talk outside it/ });

  it("is on, is closed with a press, and says what she still knows then", async () => {
    vi.mocked(api.setPartnerSight).mockResolvedValue(undefined as never);
    vi.mocked(api.spaces).mockResolvedValue([space({ partner_sight: "off" }), B]);
    await open();
    expect(sight().getAttribute("aria-checked")).toBe("true");
    expect(sight().textContent).toContain("Talking with her on Home, she can look into it");
    await act(async () => void fireEvent.click(sight()));
    expect(api.setPartnerSight).toHaveBeenCalledExactlyOnceWith("spc_a", false);
    expect(sight().getAttribute("aria-checked")).toBe("false");
    expect(sight().textContent).toContain("You closed it: there she knows its name and nothing more");
    vi.mocked(api.spaces).mockResolvedValue([space(), B]);
    await act(async () => void fireEvent.click(sight()));
    expect(api.setPartnerSight).toHaveBeenLastCalledWith("spc_a", true);
    expect(sight().getAttribute("aria-checked")).toBe("true");
  });

  it("is closed for a project on a model of this computer, and says that opening it sends its words out", async () => {
    await open([space({ partner_sight: "local" }), B]);
    expect(sight().getAttribute("aria-checked")).toBe("false");
    expect(sight().textContent).toContain("its words would leave the computer");
  });

  it("refused, says why and keeps what was", async () => {
    vi.mocked(api.setPartnerSight).mockRejectedValue(new DaemonError(503, "bad_request", "Athena's background service is not reachable"));
    await open();
    await act(async () => void fireEvent.click(sight()));
    expect(within(panel("Memory")).getByRole("alert").textContent).toBe("Athena's background service is not reachable");
    expect(sight().getAttribute("aria-checked")).toBe("true");
  });
});

describe("erasing it", () => {
  it("says what goes in the daemon's words, erases only when held, then leaves for every project", async () => {
    vi.mocked(api.eraseSpace).mockResolvedValue({ id: "spc_a", episodes: 2, facts: 3, turns: 4 } as never);
    await open();
    const erase = panel("Erase");
    expect(within(erase).getByText("Erasing Taxes removes 3 facts, 2 exchanges and its conversation. Chores are not affected.")).toBeTruthy();
    const button = within(erase).getByRole("button", { name: "Hold to erase Taxes" });
    fireEvent.click(button);
    expect(api.eraseSpace).not.toHaveBeenCalled();
    await hold(button);
    expect(api.eraseSpace).toHaveBeenCalledWith("spc_a");
    expect(useMain.getState().route).toEqual({ view: "projects" });
    expect(useMain.getState().spaces.map((s) => s.id)).toEqual(["spc_b"]);
  });

  it("one layer up, says what it keeps and for how long, and what is on paired computers", async () => {
    await open();
    await act(async () => void fireEvent.click(within(panel("Erase")).getByRole("button", { name: "Open Erase" })));
    const column = screen.getByRole("complementary", { name: "About Erase" });
    expect([...column.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Facts · 3Until you forget one", "Exchanges · 290 days"]);
    expect(within(column).getByText("A copy of its facts is on Studio PC, which erases it too.")).toBeTruthy();
  });

  it("when what it keeps cannot be read, says erasing's plain words, and one layer up why, with a retry", async () => {
    vi.mocked(api.retention).mockRejectedValueOnce(new DaemonError(503, "bad_request", "Athena's background service is not reachable"));
    await open();
    expect(within(panel("Erase")).getByText("Erasing a project takes its memory and its conversation with it. Chores are not affected.")).toBeTruthy();
    await act(async () => void fireEvent.click(within(panel("Erase")).getByRole("button", { name: "Open Erase" })));
    const column = screen.getByRole("complementary", { name: "About Erase" });
    expect(within(column).getByRole("alert").textContent).toContain("not reachable");
    await act(async () => void fireEvent.click(within(column).getByRole("button", { name: "Try again" })));
    expect(api.retention).toHaveBeenCalledTimes(2);
    expect(within(column).getByText("90 days")).toBeTruthy();
  });
});

describe("its sites", () => {
  it("a signed-in site says so, and one not looked at yet reads checking, never signed in", async () => {
    vi.mocked(api.spaceSites).mockResolvedValue([site(), site({ origin: SCHOOL, label: "The school portal", access: "unknown", checked_at: undefined })]);
    await open();
    expect(api.spaceSites).toHaveBeenCalledWith("spc_a");
    expect(siteRows().map((r) => [r.querySelector("b")!.textContent, stateOf(r), r.dataset.tone])).toEqual([
      ["The club's billing page", "signed in", "good"],
      ["The school portal", "checking", "quiet"],
    ]);
    expect(panel("Sites").querySelector(".lm-ph")!.textContent).toContain("2 sites");
    expect(within(panel("Sites")).queryByRole("button", { name: "Sign in again" })).toBeNull();
  });

  it("names a site the person is signed out of and what it blocks, and signs in again through her browser, looked at when that tab moves on", async () => {
    vi.mocked(api.spaceSites).mockResolvedValue([site({ access: "signed_out", reason: "billing.sunbeam-club.example showed its sign-in page." })]);
    vi.mocked(api.siteSignIn).mockResolvedValue({ origin: CLUB, tab: 4 });
    vi.mocked(api.siteCheck).mockResolvedValue(site());
    await open();
    const row = siteRows()[0]!;
    expect(stateOf(row)).toBe("not signed in");
    expect(row.textContent).toContain("This blocks: Club invoice check");
    expect(panel("Sites").querySelector(".lm-ph")!.textContent).toContain("1 needs you to sign in");
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Sign in again" })));
    expect(api.siteSignIn).toHaveBeenCalledWith("spc_a", CLUB);
    expect(within(siteRows()[0]!).getByText("Sign in on the page in her browser, then say so here.")).toBeTruthy();
    expect(within(siteRows()[0]!).getByRole("button", { name: "I have signed in" })).toBeTruthy();
    // another tab moving on is not this sign-in; this tab's page moving on is
    await act(async () => useMain.getState().handleEvent({ type: "wheel", wheel: { tab: 9, state: "back" } } as never));
    expect(api.siteCheck).not.toHaveBeenCalled();
    await act(async () => useMain.getState().handleEvent({ type: "wheel", wheel: { tab: 4, state: "back" } } as never));
    expect(api.siteCheck).toHaveBeenCalledWith("spc_a", CLUB);
    expect(stateOf(siteRows()[0]!)).toBe("signed in");
    expect(panel("Sites").querySelector(".lm-ph")!.textContent).not.toContain("sign in");
  });

  it("'I have signed in' looks at once, and a sign-in her browser could not open says why", async () => {
    vi.mocked(api.spaceSites).mockResolvedValue([site({ access: "signed_out" })]);
    vi.mocked(api.siteSignIn).mockRejectedValueOnce(new DaemonError(409, "bad_request", "Her browser is not open; the desktop app runs it."));
    await open();
    await act(async () => void fireEvent.click(within(siteRows()[0]!).getByRole("button", { name: "Sign in again" })));
    expect(within(siteRows()[0]!).getByRole("alert").textContent).toBe("Her browser is not open; the desktop app runs it.");
    vi.mocked(api.siteSignIn).mockResolvedValueOnce({ origin: CLUB, tab: 5 });
    vi.mocked(api.siteCheck).mockResolvedValue(site());
    await act(async () => void fireEvent.click(within(siteRows()[0]!).getByRole("button", { name: "Sign in again" })));
    await act(async () => void fireEvent.click(within(siteRows()[0]!).getByRole("button", { name: "I have signed in" })));
    expect(api.siteCheck).toHaveBeenCalledWith("spc_a", CLUB);
    expect(stateOf(siteRows()[0]!)).toBe("signed in");
  });

  it("follows a look live: a lapse changes its row and what needs the person, in words the screen uses", async () => {
    vi.mocked(api.spaceSites).mockResolvedValue([site()]);
    await open();
    expect(stateOf(siteRows()[0]!)).toBe("signed in");
    const lapsed = site({ access: "signed_out", reason: "billing.sunbeam-club.example asked for a password." });
    await act(async () => useMain.getState().handleEvent({ type: "site", space_id: "spc_a", site: lapsed }));
    expect(api.spaceSites).toHaveBeenCalledTimes(1);
    expect(stateOf(siteRows()[0]!)).toBe("not signed in");
    expect(panel("Sites").querySelector(".lm-ph")!.textContent).toContain("1 needs you to sign in");
    // another project's site changes nothing here
    await act(async () => useMain.getState().handleEvent({ type: "site", space_id: "spc_b", site: site() }));
    expect(stateOf(siteRows()[0]!)).toBe("not signed in");
    await act(async () => void fireEvent.click(within(panel("Sites")).getByRole("button", { name: "Open Sites" })));
    const column = screen.getByRole("complementary", { name: "About Sites" });
    expect(within(column).getByText("billing.sunbeam-club.example asked for a password.")).toBeTruthy();
    expect(within(column).getByText("billing.sunbeam-club.example")).toBeTruthy();
    const text = panel("Sites").textContent!.toLowerCase();
    for (const word of ["token", "cookie", "session", "oauth", "origin"]) expect(text, word).not.toContain(word);
  });

  it("says when a site could not be checked, and Check again looks now; a refusal is said beside it", async () => {
    vi.mocked(api.spaceSites).mockResolvedValue([site({ access: "unknown", reason: "Athena could not reach billing.sunbeam-club.example: no answer" })]);
    vi.mocked(api.siteCheck).mockRejectedValueOnce(new DaemonError(400, "bad_request", "Her browser is not open; the desktop app runs it."));
    await open();
    expect(stateOf(siteRows()[0]!)).toBe("could not check");
    await act(async () => void fireEvent.click(within(siteRows()[0]!).getByRole("button", { name: "Check again" })));
    expect(api.siteCheck).toHaveBeenCalledWith("spc_a", CLUB);
    expect(within(siteRows()[0]!).getByRole("alert").textContent).toBe("Her browser is not open; the desktop app runs it.");
    vi.mocked(api.siteCheck).mockResolvedValueOnce(site());
    await act(async () => void fireEvent.click(within(siteRows()[0]!).getByRole("button", { name: "Check again" })));
    expect(stateOf(siteRows()[0]!)).toBe("signed in");
    expect(within(siteRows()[0]!).queryByRole("alert")).toBeNull();
  });

  it("says why the sites could not be read, and Try again reads again; with none, says how they are set up", async () => {
    vi.mocked(api.spaceSites).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open();
    expect(within(panel("Sites")).getByRole("alert").textContent).toContain("not reachable");
    vi.mocked(api.spaceSites).mockResolvedValue([]);
    await act(async () => void fireEvent.click(within(panel("Sites")).getByRole("button", { name: "Try again" })));
    expect(within(panel("Sites")).queryByRole("alert")).toBeNull();
    expect(within(panel("Sites")).getByText("No sites yet. A build-up or a chore signs you in to the sites it needs.")).toBeTruthy();
  });
});
