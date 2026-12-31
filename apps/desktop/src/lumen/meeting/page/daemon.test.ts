// The calls the meeting makes: each on the route it belongs to, and what is answered goes where the rest of the app
// reads it, so nobody has to choose anything twice.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { EngineStatus, ErrorWord, SettingsView } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { useLocalPrefs } from "../../prefs";
import { settings } from "../testing/daemon";
import { daemon } from "./daemon";

vi.mock("../../../lib/api");

const refusal = (error: ErrorWord, reason = "No.") => new DaemonError(409, error, reason);

beforeEach(() => {
  resetMain();
  localStorage.clear();
});
afterEach(() => void vi.resetAllMocks());

describe("what is chosen in the meeting", () => {
  it("stands in the settings of the whole window at once", async () => {
    const after: SettingsView = { ...settings(), person: { name: "Alex" } };
    vi.mocked(api.setPerson).mockResolvedValue(after);
    await daemon.setPerson("Alex");
    expect(api.setPerson).toHaveBeenCalledWith({ name: "Alex" });
    expect(daemon.settings()).toBe(after);
    expect(useMain.getState().settings).toBe(after);
  });

  it("gives an engine to the whole app, and the app looks at it again", async () => {
    vi.mocked(api.chooseEngine).mockResolvedValue({ ...settings(), engine: "codex" });
    vi.mocked(api.engine).mockResolvedValue({ engine: "codex", model: "", key: "absent", simulated: false } as EngineStatus);
    await daemon.choose("codex", { model: "", insist: true });
    expect(api.chooseEngine).toHaveBeenLastCalledWith("codex", true, undefined);
    expect(useMain.getState().engine?.engine).toBe("codex");
    // the model that its card named goes with it
    await daemon.choose("local", { model: "qwen3:8b", insist: false });
    expect(api.chooseEngine).toHaveBeenLastCalledWith("local", undefined, "qwen3:8b");
  });

  it("wins over what this window had for itself: a light that was chosen here gives way", async () => {
    useLocalPrefs.setState({ session: { palette: "dune" } });
    vi.mocked(api.setLook).mockResolvedValue(settings());
    await daemon.setLook({ form: "glass" });
    expect(useLocalPrefs.getState().session).toEqual({ palette: "dune" });
    await daemon.setLook({ palette: "pearl", light_by: "hand" });
    expect(useLocalPrefs.getState().session).toEqual({});
  });

  it("hands a key on to be tried, and keeps it nowhere", async () => {
    vi.mocked(api.tryKey).mockResolvedValue({ provider: "anthropic", kind: "model", check: "works", kept: true });
    await daemon.tryKey("anthropic", "not-a-real-key");
    expect(api.tryKey).toHaveBeenCalledWith({ provider: "anthropic", kind: "model" }, "not-a-real-key");
    expect(JSON.stringify(useMain.getState()) + JSON.stringify({ ...localStorage })).not.toContain("not-a-real-key");
  });

  it("gives a key of Leonardo's to the drawing side, and says whether one is here that can be used", async () => {
    vi.mocked(api.tryKey).mockResolvedValue({ provider: "leonardo", kind: "drawing", check: "works", kept: true });
    await daemon.tryKey("leonardo", "not-a-real-key");
    expect(api.tryKey).toHaveBeenCalledWith({ provider: "leonardo", kind: "drawing" }, "not-a-real-key");
    for (const [source, here] of [["sealed", true], ["env", true], ["locked", false], ["absent", false]] as const) {
      vi.mocked(api.keys).mockResolvedValue({ keys: [{ provider: "leonardo", kind: "drawing", source, variable: "LEONARDO_API_KEY" }], sealed: true, local_only: false });
      expect(await daemon.drawing.leonardo(), source).toBe(here);
    }
  });

  it("asks for the picture itself only once it was drawn", async () => {
    const stop = new AbortController().signal;
    const how = { engine: "codex", ms: 1, simulated: false, mime: "image/png" } as const;
    const image = new Blob(["x"]);
    vi.mocked(api.drawInMeeting).mockResolvedValue(how);
    vi.mocked(api.meetingPicture).mockResolvedValue(image);
    expect(await daemon.drawing.draw(stop)).toEqual({ how, image });
    expect(api.drawInMeeting).toHaveBeenCalledWith(stop);
    vi.mocked(api.drawInMeeting).mockRejectedValue(refusal("engine_unavailable"));
    await expect(daemon.drawing.draw(stop)).rejects.toThrow();
    expect(api.meetingPicture).toHaveBeenCalledTimes(1);
  });

  it("opens the program's own sign-in, and says whether it did", async () => {
    vi.mocked(api.signInEngine).mockResolvedValue({ started: true, command: "codex login" });
    expect(await daemon.signIn("codex")).toBe(true);
    expect(api.signInEngine).toHaveBeenCalledWith("codex");
  });
});

describe("the first message", () => {
  it("is looked at with nothing sent, and sent on another call", async () => {
    await daemon.preview("codex", "I want to sell my car.");
    await daemon.preview("codex");
    await daemon.preview("local", "I want to sell my car.", "qwen3:8b");
    expect(vi.mocked(api.probeCandidate).mock.calls).toEqual([
      ["codex", { preview: true, text: "I want to sell my car." }],
      ["codex", { preview: true }],
      ["local", { preview: true, text: "I want to sell my car.", model: "qwen3:8b" }],
    ]);
    const { signal } = new AbortController();
    await daemon.send("codex", "I want to sell my car.", "", signal);
    expect(vi.mocked(api.probeCandidate).mock.lastCall).toEqual(["codex", { text: "I want to sell my car." }, signal]);
    await daemon.send("local", "I want to sell my car.", "qwen3:8b", signal);
    expect(vi.mocked(api.probeCandidate).mock.lastCall).toEqual(["local", { text: "I want to sell my car.", model: "qwen3:8b" }, signal]);
  });
});

describe("a refusal", () => {
  it("is said in its own words, and as words of ours when it was no refusal", () => {
    expect(daemon.why(refusal("engine_unavailable", "The network is down."))).toBe("The network is down.");
    // the daemon's own reasons may be half a sentence; here they stand alone
    expect(daemon.why(refusal("bad_request", "a key has no spaces in it"))).toBe("A key has no spaces in it");
    expect(daemon.why(new TypeError("Failed to fetch"))).not.toContain("fetch");
    expect(daemon.is(refusal("unknown_ref"), "unknown_ref")).toBe(true);
    expect(daemon.is(new Error("unknown_ref"), "unknown_ref")).toBe(false);
  });

  it("that means enough for now is known by the words of the programs, and nothing else is", () => {
    for (const words of [
      "You've hit your session limit · resets 7pm",
      "You've reached your weekly limit.",
      "This would pass the monthly limit of $20.",
      "OpenAI refused it: rate limit reached.",
    ])
      expect(daemon.limit(refusal("engine_unavailable", words)), words).toBe(true);
    for (const words of ["Not signed in. Run `claude auth login`.", "The network is down.", "The text is too long: the limit for one message is 4000 letters."])
      expect(daemon.limit(refusal("engine_unavailable", words)), words).toBe(false);
    expect(daemon.limit(new Error("rate limit"))).toBe(false);
  });
});
