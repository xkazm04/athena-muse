// Stop in the dock ends her reply where it stands (ADR NEXT-p): what she said stays, with one line that the
// person stopped it, and never the words for a lost connection.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { EngineStatus, SpaceSummary, TurnEvent } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "./state";
import { resetTurn } from "./turn";
import { resetVoice, useVoice } from "./words";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../voice/player", () => ({ claim: () => () => undefined, playBlob: vi.fn(async () => "played"), stopSound: vi.fn() }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };
const space = (id: string, name: string): SpaceSummary => ({ id, name, brief: "", apps: [], hue: 210, created: "2026-12-01T10:00:00Z", updated: "2026-12-01T10:00:00Z", counts: { episodes: 0, facts: 0 }, kinds: [] });

interface Run {
  on: (e: TurnEvent) => void;
  signal: AbortSignal;
  body: unknown;
  end: () => void;
  cut: (e: unknown) => void;
}

/** Each turn asked, held open so a test says what streams and when. */
let runs: Run[] = [];
let seq = 0;

const send = (run: Run, e: Record<string, unknown>) => act(async () => run.on({ ...e, seq: ++seq } as TurnEvent));
const text = (run: Run, turn: string, delta: string) => send(run, { type: "text", turn_id: turn, delta });

async function ask(question: string, turn: string): Promise<Run> {
  const box = screen.getByRole("textbox", { name: "Ask Athena" });
  fireEvent.change(box, { target: { value: question } });
  await act(async () => void fireEvent.submit(box.closest("form")!));
  const run = runs[runs.length - 1]!;
  await send(run, { type: "start", turn_id: turn, engine: "scripted", simulated: true });
  return run;
}

const go = (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

const done = async (run: Run, turn: string) => {
  await send(run, { type: "done", turn_id: turn, waiting: false });
  await act(async () => run.end());
};

const full = () => useVoice.getState().full;
const stop = () => screen.queryByRole("button", { name: "Stop her reply" });

async function open(hash: string) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [space("spc_a", "Music"), space("spc_b", "Shop")], spacesLoad: "ready", engine, active: "spc_a", waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

beforeEach(() => {
  runs = [];
  seq = 0;
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.spaceReport).mockRejectedValue(new Error("not read here"));
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(daemon.streamRun).mockImplementation(
    (body, on, signal) =>
      new Promise<void>((end, cut) => {
        runs.push({ on, signal: signal!, body, end, cut });
        signal?.addEventListener("abort", () => end());
      }),
  );
});

afterEach(() => {
  cleanup();
  resetTurn();
  vi.resetAllMocks();
  setLocale("en");
});

describe("Stop in the dock", () => {
  it("is there only while she answers in this project", async () => {
    await open("#p/spc_a/use");
    expect(stop()).toBeNull();
    const run = await ask("What waits?", "turn_1");
    expect(stop()).toBeTruthy();
    await go("#p/spc_b/use");
    expect(stop()).toBeNull();
    await go("#p/spc_a/use");
    expect(stop()).toBeTruthy();
    await done(run, "turn_1");
    expect(stop()).toBeNull();
  });

  it("ends the reply where it stands and keeps what she said", async () => {
    vi.mocked(api.stopTurn).mockResolvedValue({ turn_id: "turn_1", stopped: true });
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two tracks");
    stop()!.focus();
    await act(async () => void fireEvent.click(stop()!));
    expect(api.stopTurn).toHaveBeenCalledExactlyOnceWith("turn_1");
    const going = screen.getByRole("button", { name: "Stopping…" });
    await act(async () => void fireEvent.click(going));
    expect(api.stopTurn).toHaveBeenCalledTimes(1);
    await act(async () => run.end()); // the daemon closes the stream with no `done`
    expect(full()).toBe("Two tracks\nYou stopped it here.");
    expect(useVoice.getState()).toMatchObject({ speaking: false, failed: false, lost: null });
    expect(api.conversation).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Ask Athena" }));
    // under her words and not among them, so a long reply never scrolls it out of sight
    expect(document.querySelector(".lm-why")!.textContent).toBe("You stopped it here.");
    expect(document.querySelector(".lm-line bdi")!.textContent).toBe("Two tracks");
  });

  it("pressed before the turn has its id, is sent with it", async () => {
    vi.mocked(api.stopTurn).mockResolvedValue({ turn_id: "turn_1", stopped: true });
    await open("#p/spc_a/use");
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    fireEvent.change(box, { target: { value: "What waits?" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    await act(async () => void fireEvent.click(stop()!));
    expect(api.stopTurn).not.toHaveBeenCalled();
    await send(runs[0]!, { type: "start", turn_id: "turn_1", engine: "scripted", simulated: true });
    expect(api.stopTurn).toHaveBeenCalledExactlyOnceWith("turn_1");
  });

  it("can be pressed again when the daemon was not reached", async () => {
    vi.mocked(api.stopTurn).mockRejectedValueOnce(new Error("no answer")).mockResolvedValue({ turn_id: "turn_1", stopped: true });
    await open("#p/spc_a/use");
    await ask("What waits?", "turn_1");
    await act(async () => void fireEvent.click(stop()!));
    await act(async () => void fireEvent.click(stop()!));
    expect(api.stopTurn).toHaveBeenCalledTimes(2);
  });

  it("a reply that finished first is shown as finished", async () => {
    vi.mocked(api.stopTurn).mockResolvedValue({ turn_id: "turn_1", stopped: false });
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Nothing waits.");
    await act(async () => void fireEvent.click(stop()!));
    await done(run, "turn_1");
    expect(full()).toBe("Nothing waits.");
  });
});
