// Stop in the dock ends her reply where it stands (ADR NEXT-p): what she said stays, with one line that the
// person stopped it, and never the words for a lost connection.
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { setLocale } from "../locale/t";
import { resetTurn } from "./turn";
import { useVoice } from "./words";
import { aProject } from "../../testing/made";
import { go } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { ask, done, heldRuns, runs, send, text } from "./testing/runs";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../voice/player", () => ({ claim: () => () => undefined, playBlob: vi.fn(async () => "played"), stopSound: vi.fn() }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const space = (id: string, name: string) => aProject({ id, name, brief: "", kinds: [] });

const full = () => useVoice.getState().full;
const stop = () => screen.queryByRole("button", { name: "Stop her reply" });

async function open(hash: string) {
  await openShell(hash, { spaces: [space("spc_a", "Music"), space("spc_b", "Shop")], active: "spc_a" });
}

beforeEach(heldRuns);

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
