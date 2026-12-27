// The calls the meeting makes: each on the route it belongs to, and what is answered goes where the rest of the app
// reads it, so nobody has to choose anything twice.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { Connection, EngineStatus, ErrorWord, SettingsView, TwinDetail } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { useLocalPrefs } from "../../prefs";
import { rereadWalk, useWalk } from "../../setup/walk";
import { settings } from "../testing/daemon";
import { daemon } from "./daemon";

vi.mock("../../../lib/api");

const twin = (id: string) => ({ id }) as TwinDetail;
const refusal = (error: ErrorWord, reason = "No.") => new DaemonError(409, error, reason);

beforeEach(() => {
  resetMain();
  localStorage.clear();
  rereadWalk();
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

  it("asks which engines can think after a key was sealed, and keeps the key nowhere", async () => {
    vi.mocked(api.saveKey).mockResolvedValue({ engine: "claude_api", model: "", key: "vault", simulated: false } as unknown as EngineStatus);
    vi.mocked(api.settings).mockResolvedValue(settings());
    await daemon.saveKey("anthropic", "not-a-real-key");
    expect(api.saveKey).toHaveBeenCalledWith("not-a-real-key", "anthropic");
    expect(api.settings).toHaveBeenCalledOnce();
    expect(JSON.stringify(useMain.getState()) + JSON.stringify({ ...localStorage })).not.toContain("not-a-real-key");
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

describe("the twin of the meeting", () => {
  it("is made once, and the plain pages of the setup know the same one", async () => {
    vi.mocked(api.createTwin).mockResolvedValue(twin("twn_1"));
    vi.mocked(api.twin).mockResolvedValue(twin("twn_1"));
    expect(await daemon.twin.read()).toBeNull();
    expect((await daemon.twin.make()).id).toBe("twn_1");
    expect((await daemon.twin.make()).id).toBe("twn_1");
    expect(api.createTwin).toHaveBeenCalledOnce();
    expect(useWalk.getState().walk.twinId).toBe("twn_1");
  });

  it("is made again when the first one was erased, and not when it cannot be read", async () => {
    useWalk.getState().set((w) => void (w.twinId = "twn_old"));
    vi.mocked(api.twin).mockRejectedValueOnce(refusal("unknown_ref"));
    vi.mocked(api.createTwin).mockResolvedValue(twin("twn_2"));
    expect((await daemon.twin.make()).id).toBe("twn_2");
    vi.mocked(api.twin).mockRejectedValueOnce(refusal("engine_unavailable"));
    await expect(daemon.twin.make()).rejects.toThrow();
    expect(api.createTwin).toHaveBeenCalledOnce();
  });

  it("leaves one that works already alone, and knows whose engine reads for the one they had begun", async () => {
    const page = (...states: string[]) => ({ twins: states.map((state, i) => ({ id: `twn_${i}`, state })), stats: {} }) as unknown as Awaited<ReturnType<typeof api.twins>>;
    for (const [states, works] of [[[], false], [["setting_up"], false], [["setting_up", "paused"], true], [["live"], true]] as const) {
      vi.mocked(api.twins).mockResolvedValue(page(...states));
      expect(await daemon.twin.works()).toBe(works);
    }
    expect(await daemon.twin.mind()).toBeNull();
    useWalk.getState().set((w) => void (w.twinId = "twn_1"));
    vi.mocked(api.twin).mockResolvedValue({ ...twin("twn_1"), space_id: "spc_1" });
    vi.mocked(api.spaces).mockResolvedValue([{ id: "spc_0", engine: "local" }, { id: "spc_1" }] as unknown as Awaited<ReturnType<typeof api.spaces>>);
    expect(await daemon.twin.mind()).toBeNull();
    vi.mocked(api.spaces).mockResolvedValue([{ id: "spc_1", engine: "codex" }] as unknown as Awaited<ReturnType<typeof api.spaces>>);
    expect(await daemon.twin.mind()).toBe("codex");
  });

  it("asks for how they write, and for nothing about them", async () => {
    await daemon.twin.learn("twn_1", ["s1", "s2"]);
    expect(vi.mocked(api.twinSamples).mock.calls).toEqual([["twn_1", ["s1", "s2"], false]]);
  });

  it("reads only accounts that are signed in and hold messages", async () => {
    const all = [
      { kind: "gmail", status: "connected", account: "alex@example.com" },
      { kind: "slack", status: "available" },
      { kind: "github", status: "connected", account: "alex" },
      { kind: "outlook", status: "connected" },
    ] as unknown as Connection[];
    vi.mocked(api.connections).mockResolvedValue(all);
    expect(await daemon.twin.mailboxes()).toEqual([
      { kind: "gmail", account: "alex@example.com" },
      { kind: "outlook", account: "" },
    ]);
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
