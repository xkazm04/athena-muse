// A project's twin over the daemon's own answers: fixture/twins.ts is what the routes answered when
// scripts/twin_fixture.py drove the daemon (scripted engine, the twin tests' fake Gmail and Notion; every
// object checked against athena.contracts, tests/test_twin_fixture.py keeps it current). A live
// twin, a twin being set up and its voice draw those answers as they are. Invented data.

import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { TwinSummary } from "../../lib/contract";
import { useMain } from "../../main/store";
import { space } from "../places/testing/spaces";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { resetConverse } from "./converse";
import { TWIN_FIXTURE as FX } from "./fixture/twins";
import { resetTwinsData } from "./store";
import { panel } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { openShell } from "../../testing/shell";

vi.mock("../../lib/api", async (real) => (await import("../../testing/quiet")).quietAll(await real(), "isNotBuilt"));
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const [DESK, FAMILY, PARTNERS] = FX.page.twins;

/** The page of a twin, under its project. */
async function open(tw: TwinSummary, page = "") {
  await openShell(`#projects/${tw.space_id}/twin${page}`, { active: undefined, spaces: [space({ id: tw.space_id })] });
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetTwinsData();
  resetConverse();
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.connections).mockResolvedValue([]);
  vi.mocked(api.twins).mockResolvedValue(FX.page);
});

tidy();

describe("a project's twin on the daemon's own answers", () => {
  it("the fixture is the generator's three twins: one live, one paused, one being set up", () => {
    expect(FX.page.twins.map((tw) => [tw.name, tw.state])).toEqual([
      ["Client desk", "live"],
      ["Family admin", "paused"],
      ["Partnerships", "setting_up"],
    ]);
  });

  it("a live twin draws its channels, the drafts that wait and its missions as the daemon answered", async () => {
    vi.mocked(api.twin).mockResolvedValue(FX.details[DESK!.id]!);
    await open(DESK!);
    expect(await screen.findByText(FX.details[DESK!.id]!.purpose)).toBeTruthy();
    expect(within(panel("Channels")).getAllByText(/Gmail/).length).toBeGreaterThan(0);
    const waiting = panel("Waiting for you");
    expect(waiting.querySelectorAll(".lm-tw-item").length).toBe(DESK!.waiting.length);
    expect(within(panel("Missions")).getByText("Get Oren's sign-off on the artwork quote")).toBeTruthy();
  });

  it("a twin being set up asks her question from the frame the daemon answered, with its suggestions", async () => {
    const frame = FX.setup.frames[2]!;
    vi.mocked(api.twin).mockResolvedValue(frame.twin);
    await open(PARTNERS!);
    const ask = frame.twin.ask!;
    expect(await screen.findByText(ask.text, { selector: "p" })).toBeTruthy();
    for (const s of ask.suggestions) expect(within(panel("Her question")).getByRole("button", { name: s })).toBeTruthy();
  });

  it("opens a draft that waits on its own page, and a handed-back mission as its script", async () => {
    vi.mocked(api.twin).mockResolvedValue(FX.details[DESK!.id]!);
    await open(DESK!);
    const draft = DESK!.waiting[0]!;
    await act(async () => void fireEvent.click(within(panel("Waiting for you")).getByText(`To ${draft.to}`)));
    expect(useMain.getState().route).toEqual({ view: "twin_draft", space: DESK!.space_id, draft: draft.id });
    cleanup();
    await open(DESK!);
    const handed = DESK!.missions.find((m) => m.state === "handed_back")!;
    await act(async () => void fireEvent.click(within(panel("Missions")).getByText(handed.title)));
    expect(useMain.getState().route).toEqual({ view: "twin_mission", space: DESK!.space_id, mission: handed.id });
  });

  it("a paused twin says it is paused and goes live again with one press; its entry says no mission starts", async () => {
    const family = FX.details[FAMILY!.id]!;
    vi.mocked(api.twin).mockResolvedValue(family);
    vi.mocked(api.twinGoLive).mockResolvedValue({ ...family, state: "live" });
    await open(FAMILY!);
    await screen.findByText(family.purpose);
    expect(document.body.textContent).toMatch(/Paused/);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Go live again" })));
    expect(api.twinGoLive).toHaveBeenCalledWith(FAMILY!.id);
    expect(api.twinPause).not.toHaveBeenCalled();
    cleanup();
    vi.mocked(api.twinThreads).mockResolvedValue([]);
    await open(FAMILY!, "/entry");
    expect(await screen.findByText("It is not live: a mission starts once it is issued and not paused.")).toBeTruthy();
  });

  it("a draft that no longer waits says so, and leads back to its twin", async () => {
    vi.mocked(api.twin).mockResolvedValue(FX.details[DESK!.id]!);
    await open(DESK!, "/draft/dr_signed_already");
    expect(await screen.findByRole("heading", { level: 1, name: "This draft no longer waits" })).toBeTruthy();
    await act(async () => void fireEvent.click(within(panel("Its draft")).getByRole("button", { name: /Client desk/ })));
    expect(useMain.getState().route).toEqual({ view: "twin", space: DESK!.space_id });
  });

  it("its voice reads how it sounds now from the daemon's preview, simulated and saying what changed", async () => {
    vi.mocked(api.twin).mockResolvedValue(FX.setup.golive);
    vi.mocked(api.twinPreview).mockResolvedValue(FX.previews[FX.setup.twinId]!);
    await open(PARTNERS!, "/voice");
    const preview = FX.previews[FX.setup.twinId]!;
    const sounds = panel("How it sounds now");
    expect(await within(sounds).findByText(preview.inbound)).toBeTruthy();
    expect(within(sounds).getByText(/^\(Simulated\) Hello, thanks for writing!/)).toBeTruthy();
    expect(within(sounds).getByText(/1 more message you rewrote in your own words/)).toBeTruthy();
  });
});
