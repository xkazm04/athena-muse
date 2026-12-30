// The project's twin on its page (ADR 0210): where there is none, one begins here, but not in a closed project; her
// proposal waits for its signature, which leads to the setup; one being set up shows her question; a live one is paused
// with one press and its limits open with one, and what the daemon says of it is read again.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AppEvent, Card, SpaceSummary, TwinDetail } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { panel } from "../../../testing/hands";
import { openShell } from "../../../testing/shell";
import { tidy } from "../../../testing/tidy";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { TWIN_FIXTURE as FX } from "../../twins/fixture/twins";
import { onTwinsEvent, resetTwinsData } from "../../twins/store";
import { space } from "../testing/spaces";

vi.mock("../../../lib/api", async (real) => (await import("../../../testing/quiet")).quietAll(await real(), "isNotBuilt"));
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const [DESK, FAMILY, PARTNERS] = FX.page.twins.map((row) => FX.details[row.id] ?? FX.setup.frames[2]!.twin);

const PROPOSAL: Card = {
  id: "card_t",
  space_id: "spc_1",
  action: "twin_add",
  label: "Add a twin that writes to people as you in this project: It would answer the shop's mail.",
  args: { why: "It would answer the shop's mail.", channels: ["gmail"] },
  state: "waiting",
  created: "2026-12-30T10:00:00Z",
};

/** The page of a project that has this twin, or none. */
async function open(twin: TwinDetail | null, { project = {} as Partial<SpaceSummary>, waiting = [] as Card[] } = {}) {
  vi.mocked(api.twins).mockResolvedValue({ ...FX.page, twins: twin ? [{ ...twin, space_id: "spc_1" }] : [] });
  if (twin) vi.mocked(api.twin).mockResolvedValue({ ...twin, space_id: "spc_1" });
  await openShell("#projects/spc_1", { spaces: [space({ id: "spc_1", ...project })], waiting });
}
const press = (name: string | RegExp, where = panel("Twin")) => act(async () => void fireEvent.click(within(where).getByRole("button", { name })));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetTwinsData();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_1", kept: [], stopped: [], elsewhere: "", erase: "" });
  for (const list of [api.connections, api.spaceRoutines, api.spaceSites, api.spaceApps, api.listAgents]) vi.mocked(list).mockResolvedValue([]);
});

tidy();

describe("a project with no twin", () => {
  it("begins one in this project, in her conversation", async () => {
    await open(null);
    await press("Start a twin");
    expect(window.location.hash).toBe("#projects/spc_1/twin");
    expect(panel("Who it speaks as")).toBeTruthy();
  });

  it("offers none once it is closed", async () => {
    await open(null, { project: { phase: "closed" } });
    expect(await screen.findByRole("region", { name: "Memory" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Twin" })).toBeNull();
  });

  it("shows what she proposed, and its signature leads to the setup", async () => {
    await open(null, { waiting: [PROPOSAL] });
    expect(panel("Twin").textContent).toContain("It would answer the shop's mail.");
    expect(within(panel("Twin")).queryByRole("button", { name: "Start a twin" })).toBeNull();
    await press("Sign");
    vi.mocked(api.decide).mockResolvedValue({ ...PROPOSAL, state: "approved", outcome: "Your twin is in this project." });
    vi.mocked(api.twins).mockResolvedValue({ ...FX.page, twins: [{ ...PARTNERS!, space_id: "spc_1" }] });
    vi.mocked(api.twin).mockResolvedValue({ ...PARTNERS!, space_id: "spc_1" });
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    await act(async () => {
      fireEvent.pointerDown(within(sheet).getByRole("button", { name: "Hold to sign" }));
      await new Promise((r) => setTimeout(r, 40));
    });
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith("card_t", "approve", undefined));
    expect(window.location.hash).toBe("#projects/spc_1"); // its receipt is read first
    await act(async () => void fireEvent.click(within(sheet).getByRole("button", { name: "Close" })));
    expect(window.location.hash).toBe("#projects/spc_1/twin");
    expect(await screen.findByText(PARTNERS!.ask!.text, { selector: "p" })).toBeTruthy();
  });
});

describe("a project's twin", () => {
  it("being set up, shows how far it is and her question, and goes on there", async () => {
    await open(PARTNERS!);
    expect(panel("Twin").textContent).toContain(`Set up ${PARTNERS!.readiness}%`);
    expect(panel("Twin").textContent).toContain(PARTNERS!.ask!.text);
    await press("Go on");
    expect(useMain.getState().route).toEqual({ view: "twin", space: "spc_1" });
  });

  it("live, is paused with one press, and says why where that is refused", async () => {
    vi.mocked(api.twinPause).mockRejectedValueOnce(new DaemonError(503, "bad_request", "Not now."));
    await open(DESK!);
    await press("Pause");
    expect(panel("Twin").textContent).toContain("Not now.");
    vi.mocked(api.twinPause).mockResolvedValue({ ...DESK!, space_id: "spc_1", state: "paused" });
    await press("Pause");
    expect(api.twinPause).toHaveBeenLastCalledWith(DESK!.id);
    expect(within(panel("Twin")).getByRole("button", { name: "Go live again" })).toBeTruthy();
  });

  it("opens a line's level and limits with one press", async () => {
    await open(DESK!);
    await press(/^Gmail/);
    expect(screen.getByRole("region", { name: "Level" })).toBeTruthy();
    expect(screen.getByRole("form", { name: "Its rules" })).toBeTruthy();
  });

  it("paused in a closed project, says so and offers no way to go live", async () => {
    await open(FAMILY!, { project: { phase: "closed" } });
    expect(panel("Twin").textContent).toMatch(/Paused/);
    expect(within(panel("Twin")).queryByRole("button", { name: "Go live again" })).toBeNull();
  });

  it("is read again when the daemon says it changed", async () => {
    await open(DESK!);
    vi.mocked(api.twin).mockResolvedValue({ ...DESK!, space_id: "spc_1", state: "paused" });
    await act(async () => onTwinsEvent({ type: "twin_changed", twin_id: DESK!.id } as AppEvent));
    expect(await within(panel("Twin")).findByRole("button", { name: "Go live again" })).toBeTruthy();
  });
});
