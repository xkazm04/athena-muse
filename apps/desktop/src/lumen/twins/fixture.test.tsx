// The twins stage over the daemon's own answers: fixture/twins.ts is what the routes answered when
// scripts/twin_fixture.py drove the daemon (scripted engine, the twin tests' fake Gmail and Notion; every
// object checked against athena.contracts, tests/test_twin_fixture.py keeps it current). The overview, a live
// twin, a twin being set up and its voice draw those answers as they are. Invented data.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { EngineStatus } from "../../lib/contract";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { resetConverse } from "./converse";
import { TWIN_FIXTURE as FX } from "./fixture/twins";
import { resetTwinsData } from "./store";

vi.mock("../../lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/api")>();
  const mocked = Object.fromEntries(Object.entries(real).map(([k, v]) => [k, typeof v === "function" ? vi.fn() : v]));
  return { ...mocked, isNotBuilt: real.isNotBuilt };
});
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };
const [DESK, FAMILY, PARTNERS] = FX.page.twins;

async function open(hash: string) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [], spacesLoad: "ready", engine, active: undefined, waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

const panel = (name: string) => screen.getByRole("region", { name });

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

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
});

describe("the twins stage on the daemon's own answers", () => {
  it("the fixture is the generator's three twins: one live, one paused, one being set up", () => {
    expect(FX.page.twins.map((tw) => [tw.name, tw.state])).toEqual([
      ["Client desk", "live"],
      ["Family admin", "paused"],
      ["Partnerships", "setting_up"],
    ]);
  });

  it("the overview draws every twin with its standing, each draft that waits and every mission", async () => {
    await open("#twins");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("3 twins speak for you");
    const wallet = panel("Your twins");
    expect(within(wallet).getByText(DESK!.name)).toBeTruthy();
    expect(within(wallet).getByText("Paused")).toBeTruthy();
    expect(within(wallet).getByText(`Set up ${PARTNERS!.readiness}%`)).toBeTruthy();
    const queue = panel("Waiting for you");
    for (const d of DESK!.waiting) expect(within(queue).getByText(`To ${d.to}`)).toBeTruthy();
    expect(within(queue).getByText(/Less sure than its bar/)).toBeTruthy();
    expect(within(queue).getByText(/It named a risk/)).toBeTruthy();
    const ledger = panel("Missions");
    const missions = [...DESK!.missions, ...FAMILY!.missions];
    expect(ledger.querySelectorAll(".lm-tw-item").length).toBe(missions.length);
    expect(within(ledger).getByText("Answer Pia's rush request for the poster")).toBeTruthy();
    const week = panel("This week");
    expect(within(week).getByText("Waiting for you").nextSibling?.textContent).toBe(String(FX.page.stats.waiting_for_you));
  });

  it("a live twin draws its channels, the drafts that wait and its missions as the daemon answered", async () => {
    vi.mocked(api.twin).mockResolvedValue(FX.details[DESK!.id]!);
    await open(`#twin/${DESK!.id}`);
    expect(await screen.findByText(FX.details[DESK!.id]!.purpose)).toBeTruthy();
    expect(within(panel("Channels")).getAllByText(/Gmail/).length).toBeGreaterThan(0);
    const waiting = panel("Waiting for you");
    expect(waiting.querySelectorAll(".lm-tw-item").length).toBe(DESK!.waiting.length);
    expect(within(panel("Missions")).getByText("Get Oren's sign-off on the artwork quote")).toBeTruthy();
  });

  it("a twin being set up asks her question from the frame the daemon answered, with its suggestions", async () => {
    const frame = FX.setup.frames[2]!;
    vi.mocked(api.twin).mockResolvedValue(frame.twin);
    await open(`#twin/${FX.setup.twinId}`);
    const ask = frame.twin.ask!;
    expect(await screen.findByText(ask.text, { selector: "p" })).toBeTruthy();
    for (const s of ask.suggestions) expect(within(panel("Her question")).getByRole("button", { name: s })).toBeTruthy();
  });

  it("the overview opens a waiting draft on its own page, a twin from its card, and a handed-back mission as its script", async () => {
    await open("#twins");
    const draft = DESK!.waiting[0]!;
    await act(async () => void fireEvent.click(within(panel("Waiting for you")).getByText(`To ${draft.to}`)));
    expect(useMain.getState().route).toEqual({ view: "twin_draft", id: DESK!.id, draft: draft.id });
    cleanup();
    await open("#twins");
    await act(async () => void fireEvent.click(within(panel("Your twins")).getByText(FAMILY!.name)));
    expect(useMain.getState().route).toEqual({ view: "twin", id: FAMILY!.id });
    cleanup();
    await open("#twins");
    const handed = DESK!.missions.find((m) => m.state === "handed_back")!;
    await act(async () => void fireEvent.click(within(panel("Missions")).getByText(handed.title)));
    expect(useMain.getState().route).toEqual({ view: "twin_mission", id: DESK!.id, mission: handed.id });
  });

  it("a paused twin says it is paused and goes live again with one press; its entry says no mission starts", async () => {
    const family = FX.details[FAMILY!.id]!;
    vi.mocked(api.twin).mockResolvedValue(family);
    vi.mocked(api.twinGoLive).mockResolvedValue({ ...family, state: "live" });
    await open(`#twin/${FAMILY!.id}`);
    await screen.findByText(family.purpose);
    expect(document.body.textContent).toMatch(/Paused/);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Go live again" })));
    expect(api.twinGoLive).toHaveBeenCalledWith(FAMILY!.id);
    expect(api.twinPause).not.toHaveBeenCalled();
    cleanup();
    vi.mocked(api.twinThreads).mockResolvedValue([]);
    await open(`#twin/${FAMILY!.id}/entry`);
    expect(await screen.findByText("It is not live: a mission starts once it is issued and not paused.")).toBeTruthy();
  });

  it("a draft that no longer waits says so, and leads back to its twin", async () => {
    vi.mocked(api.twin).mockResolvedValue(FX.details[DESK!.id]!);
    await open(`#twin/${DESK!.id}/draft/dr_signed_already`);
    expect(await screen.findByRole("heading", { level: 1, name: "This draft no longer waits" })).toBeTruthy();
    await act(async () => void fireEvent.click(within(panel("Its draft")).getByRole("button", { name: /Client desk/ })));
    expect(useMain.getState().route).toEqual({ view: "twin", id: DESK!.id });
  });

  it("its voice reads how it sounds now from the daemon's preview, simulated and saying what changed", async () => {
    vi.mocked(api.twin).mockResolvedValue(FX.setup.golive);
    vi.mocked(api.twinPreview).mockResolvedValue(FX.previews[FX.setup.twinId]!);
    await open(`#twin/${FX.setup.twinId}/voice`);
    const preview = FX.previews[FX.setup.twinId]!;
    const sounds = panel("How it sounds now");
    expect(await within(sounds).findByText(preview.inbound)).toBeTruthy();
    expect(within(sounds).getByText(/^\(Simulated\) Hello, thanks for writing!/)).toBeTruthy();
    expect(within(sounds).getByText(/1 more message you rewrote in your own words/)).toBeTruthy();
  });
});
