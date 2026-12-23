// Her answer follows the person (ADR NEXT-i): leaving a page mid-reply leaves the reply coming, its words
// wait with their project and are shown whole there, read aloud once and never as a fragment, and a lost
// stream says so and reads the kept reply back.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { EngineStatus, SpaceSummary, Turn, TurnEvent, VoiceStatus } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetReading } from "../voice/readout";
import { useVoiceStatus } from "../voice/status";
import { resetShell } from "./state";
import { resetTurn, runTurn, useTurn } from "./turn";
import { resetVoice, say, useVoice } from "./words";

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

const bubble = () => screen.queryByRole("status", { name: "Athena's reply" });
const read = () => vi.mocked(api.say).mock.calls.map((c) => c[0]);

async function open(hash: string, speaking = false) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [space("spc_a", "Music"), space("spc_b", "Shop")], spacesLoad: "ready", engine, active: "spc_a", waiting: [] });
  if (speaking) useVoiceStatus.setState({ status: { hear: { engine: "off", state: "off" }, speak: { engine: "on_device", state: "ready" }, voice: "af_heart", voices: [], rate: 100 } as VoiceStatus, loaded: true });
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
  vi.mocked(api.say).mockImplementation(async (line) => new Blob([line]));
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
  resetReading();
  useVoiceStatus.setState({ status: null, loaded: false });
  vi.resetAllMocks();
  setLocale("en");
});

describe("her answer follows the person", () => {
  it("keeps coming through another phase and another place, and is whole once she is done", async () => {
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two tracks ");
    await go("#p/spc_a/develop");
    expect(run.signal.aborted).toBe(false);
    expect(useVoice.getState()).toMatchObject({ speaking: true, full: "Two tracks " });
    await go("#p/spc_b/use");
    expect(bubble()).toBeNull();
    await text(run, "turn_1", "wait.");
    await done(run, "turn_1");
    await act(async () => void say("A line of this page."));
    await go("#p/spc_a/use");
    expect(bubble()!.textContent).toContain("You: What waits?");
    expect(bubble()!.textContent).toContain("Two tracks wait.");
    expect(useVoice.getState().speaking).toBe(false);
  });

  it("says she is still answering on return, and draws nothing of it for another project", async () => {
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two ");
    await go("#p/spc_b/use");
    await act(async () => void say("A line of this page."));
    await text(run, "turn_1", "tracks ");
    expect(useVoice.getState().full).toBe("A line of this page.");
    await go("#p/spc_a/use");
    expect(useVoice.getState()).toMatchObject({ speaking: true, full: "Two tracks " });
    await text(run, "turn_1", "wait.");
    expect(bubble()!.textContent).toContain("Two tracks wait.");
  });

  it("keeps each project's reply when another is asked, and stops neither", async () => {
    await open("#p/spc_a/use");
    const a = await ask("In A?", "turn_1");
    await text(a, "turn_1", "Answer A");
    await go("#p/spc_b/use");
    const b = await ask("In B?", "turn_2");
    await text(b, "turn_2", "Answer B");
    await text(a, "turn_1", " whole.");
    await done(a, "turn_1");
    expect(a.signal.aborted).toBe(false);
    expect(api.stopTurn).not.toHaveBeenCalled();
    expect(useVoice.getState().full).toBe("Answer B");
    await go("#p/spc_a/use");
    expect(useVoice.getState().full).toBe("Answer A whole.");
    await go("#p/spc_b/use");
    expect(useVoice.getState()).toMatchObject({ full: "Answer B", speaking: true });
    expect(useTurn.getState().running).toBe(false);
  });

  it("does not show a turn stopped by a question about another project as still coming", async () => {
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two ");
    await act(async () => void runTurn("And the shop?", "spc_b"));
    expect(api.stopTurn).toHaveBeenCalledWith("turn_1");
    await go("#p/spc_b/use");
    await go("#p/spc_a/use");
    expect(bubble()).toBeNull();
  });

  it("keeps another project's reply coming when the turn on screen is reset (a need forgotten)", async () => {
    await open("#p/spc_a/use");
    const a = await ask("In A?", "turn_1");
    await go("#p/spc_b/use");
    await ask("In B?", "turn_2");
    await act(async () => {
      resetTurn();
      resetVoice();
    });
    await go("#p/spc_a/use");
    await text(a, "turn_1", "Answer A");
    expect(a.signal.aborted).toBe(false);
    expect(useVoice.getState().full).toBe("Answer A");
  });

  it("shows why a turn stopped while the person was away", async () => {
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two ");
    await go("#p/spc_b/use");
    await send(run, { type: "error", error: "engine_unavailable", reason: "Meta is rate limiting" });
    await act(async () => run.end());
    await go("#p/spc_a/use");
    expect(useVoice.getState().full).toBe("Two \nMeta is rate limiting");
    expect(bubble()!.textContent).toContain("Meta is rate limiting");
    expect(useVoice.getState().failed).toBe(true);
  });
});

describe("a stage's opening line", () => {
  const opening = () => act(async () => void say("This stage opens with a line.", { opening: true }));

  it("gives way to a reply still coming, one that ended on this stage and one that came back to it", async () => {
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two tracks ");
    await go("#p/spc_a/develop");
    await opening();
    expect(useVoice.getState()).toMatchObject({ speaking: true, full: "Two tracks " });
    await text(run, "turn_1", "wait.");
    await done(run, "turn_1");
    await opening();
    expect(useVoice.getState().full).toBe("Two tracks wait.");

    const second = await ask("And then?", "turn_2");
    await go("#p/spc_b/use");
    await act(async () => void say("A line of this page."));
    await text(second, "turn_2", "Nothing.");
    await done(second, "turn_2");
    await go("#p/spc_a/develop");
    await opening();
    expect(useVoice.getState().full).toBe("Nothing.");
  });

  it("is said over a reply that was whole before the stage opened, and over another project's", async () => {
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two tracks wait.");
    await done(run, "turn_1");
    await go("#p/spc_a/develop");
    await opening();
    expect(useVoice.getState().full).toBe("This stage opens with a line.");

    await ask("And then?", "turn_2");
    await go("#p/spc_b/use");
    await opening();
    expect(useVoice.getState().full).toBe("This stage opens with a line.");
  });

  it("does not hold back a line she says because the person did something", async () => {
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two tracks wait.");
    await done(run, "turn_1");
    await act(async () => void say("Marked."));
    expect(useVoice.getState().full).toBe("Marked.");
  });
});

describe("read aloud", () => {
  it("never reads a fragment on leaving, and reads the whole reply once, where its project is", async () => {
    await open("#p/spc_a/use", true);
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two tracks ");
    await go("#p/spc_a/develop");
    await go("#p/spc_b/use");
    expect(read()).toEqual([]);
    await text(run, "turn_1", "wait.");
    await done(run, "turn_1");
    expect(read()).toEqual([]);
    await go("#p/spc_a/use");
    expect(read()).toEqual(["Two tracks wait."]);
    await go("#p/spc_b/use");
    await go("#p/spc_a/use");
    expect(read()).toEqual(["Two tracks wait."]);
  });

  it("waits for the project too when the voice still holds the reply finished away", async () => {
    await open("#p/spc_a/use", true);
    const run = await ask("What waits?", "turn_1");
    await go("#p/spc_b/use");
    await text(run, "turn_1", "Two tracks wait.");
    await done(run, "turn_1");
    expect(read()).toEqual([]);
    await go("#p/spc_a/use");
    expect(read()).toEqual(["Two tracks wait."]);
  });
});

describe("a stream that is lost", () => {
  const kept = (over: Partial<Turn> = {}): Turn => ({ id: "turn_1", space_id: "spc_a", role: "athena", text: "Two tracks wait.", created: "2026-12-23T10:00:00Z", answers: "turn_q", ...over });
  const lost = "The connection was lost before her reply finished. If she finishes it, it shows here.";
  const ended = (turn: string) => act(async () => useMain.getState().handleEvent({ type: "turn_done", space_id: "spc_a", turn_id: turn }));

  async function cutOff(speaking = false, how: "cut" | "end" = "cut") {
    vi.mocked(api.spaces).mockResolvedValue([space("spc_a", "Music")]);
    await open("#p/spc_a/use", speaking);
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two ");
    await act(async () => (how === "cut" ? run.cut(new DaemonError(0, "bad_request", "gone")) : run.end()));
    return run;
  }

  it("says so, reads nothing aloud, and takes the kept reply when the turn ends in the daemon", async () => {
    vi.mocked(api.conversation).mockResolvedValue([]);
    await cutOff(true, "end");
    expect(bubble()!.textContent).toContain(lost);
    expect(useVoice.getState()).toMatchObject({ failed: true, speaking: false });
    expect(read()).toEqual([]);
    vi.mocked(api.conversation).mockResolvedValue([kept()]);
    await ended("turn_other");
    expect(useVoice.getState().failed).toBe(true);
    await ended("turn_1");
    expect(api.conversation).toHaveBeenLastCalledWith("spc_a");
    expect(useVoice.getState()).toMatchObject({ full: "Two tracks wait.", failed: false, speaking: false, lost: null });
    expect(read()).toEqual(["Two tracks wait."]);
  });

  it("reads nothing aloud of a reply the person stopped, and the next one whole", async () => {
    vi.mocked(api.spaces).mockResolvedValue([space("spc_a", "Music")]);
    vi.mocked(api.stopTurn).mockResolvedValue({ turn_id: "turn_1", stopped: true });
    await open("#p/spc_a/use", true);
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two tracks");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Stop her reply" })));
    await act(async () => run.end());
    expect(useVoice.getState()).toMatchObject({ why: "You stopped it here.", failed: false, speaking: false });
    expect(read()).toEqual([]);
    const next = await ask("And now?", "turn_2");
    await text(next, "turn_2", "Two tracks wait.");
    await done(next, "turn_2");
    expect(useVoice.getState().why).toBe("");
    expect(read()).toEqual(["Two tracks wait."]);
  });

  it("reads a reply the person stopped as a fact, not as a failure", async () => {
    vi.mocked(api.conversation).mockResolvedValue([kept({ text: "Two ", stopped: "You stopped it here.", stopped_code: { code: "engines.stopped", values: {} } })]);
    await cutOff();
    expect(useVoice.getState()).toMatchObject({ full: "Two \nYou stopped it here.", failed: false, lost: null });
  });

  it("takes the reply at once when it is kept already, a stopped one with its reason", async () => {
    vi.mocked(api.conversation).mockResolvedValue([kept({ text: "", stopped: "Meta is rate limiting", parts: [{ kind: "text", text: "Two " }] })]);
    await cutOff();
    expect(useVoice.getState()).toMatchObject({ full: "Two \nMeta is rate limiting", failed: true, lost: null });
  });

  it("finds the reply the daemon closed at its next start when events were missed, and keeps what had come", async () => {
    vi.mocked(api.conversation).mockResolvedValue([]);
    await cutOff();
    expect(screen.queryByRole("button", { name: "Fetch her reply" })).not.toBeNull();
    const why = "Athena closed before she answered.";
    vi.mocked(api.conversation).mockResolvedValue([kept({ text: "", stopped: why, stopped_code: { code: "engines.closed", values: {} } })]);
    await act(async () => useMain.getState().handleEvent({ type: "resync" }));
    expect(useVoice.getState()).toMatchObject({ full: `Two \n${why}`, why, failed: true, lost: null });
    expect(screen.queryByRole("button", { name: "Fetch her reply" })).toBeNull();
  });

  it("says when it cannot be read back, and reads it on a retry", async () => {
    vi.mocked(api.conversation).mockRejectedValue(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await cutOff();
    expect(bubble()!.textContent).toContain("Athena's background service is not reachable");
    const retry = screen.getByRole("button", { name: "Fetch her reply" });
    vi.mocked(api.conversation).mockResolvedValue([]);
    await act(async () => void fireEvent.click(retry));
    expect(bubble()!.textContent).toContain("Her reply is not in the conversation yet.");
    vi.mocked(api.conversation).mockResolvedValue([kept()]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Fetch her reply" })));
    expect(bubble()!.textContent).toContain("Two tracks wait.");
    expect(screen.queryByRole("button", { name: "Fetch her reply" })).toBeNull();
  });

  it("leaves a new window after the one that asked died with nothing half drawn", async () => {
    await open("#p/spc_a/use");
    const run = await ask("What waits?", "turn_1");
    await text(run, "turn_1", "Two ");
    cleanup();
    resetVoice();
    resetTurn();
    await open("#p/spc_a/use");
    expect(bubble()).toBeNull();
  });
});
