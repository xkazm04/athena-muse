import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Connection, EngineOption, EngineStatus, Sample, SettingsView, TwinDetail } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice, spokenOf, useVoice as useWords } from "../shell/words";
import { resetReading, useReading } from "../voice/readout";
import { resetVoiceStatus } from "../voice/status";
import { useSetupData } from "./daemon";
import { useRun } from "./run";
import { useVoice, type VoiceStatus } from "./voice";
import { blank, useWalk, type Walk } from "./walk";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
  request: vi.fn(),
  requestBlob: vi.fn(),
}));

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };

const option = (id: EngineOption["id"], over: Partial<EngineOption> = {}): EngineOption =>
  ({ id, readiness: "ready", provider: "", version: 1, destination: "cloud", billing: "plan", auth: "sign_in", capabilities: [], hosts: [], ...over }) as EngineOption;

const OPENAI_KEY_LATER = "Not built yet: an OpenAI key arrives with the OpenAI adapter.";
const view = {
  engine: "scripted",
  source: "default",
  local_only: false,
  keys: {},
  engines: [option("claude_code"), option("claude_api"), option("codex"), option("openai_api", { readiness: "planned", reason: OPENAI_KEY_LATER })],
  tone: { writing: { warmth: 2, brevity: 2, challenge: 2, initiative: 2 }, talking: { mode: "text", speed: 1, detail: "balanced", delivery: "warm" }, hearing: { mode: "type", hold_key: "ControlRight" } },
} as unknown as SettingsView;

// what the daemon's router answers for a route this build does not have
const notFound = () => new DaemonError(404, "bad_request", "Not Found");
const status: VoiceStatus = {
  hear: { engine: "off", state: "off" },
  speak: { engine: "on_device", state: "absent", size_mb: 357 },
  voice: "af_heart",
  voices: [
    { id: "af_heart", label: "Heart" },
    { id: "bm_george", label: "George" },
  ],
  rate: 100,
};

function setWalk(fn: (w: Walk) => void) {
  const w = blank();
  fn(w);
  localStorage.setItem("athena.lumen.setup", JSON.stringify(w));
  useWalk.setState({ walk: w, exposed: false, layer: null, landed: null, pv: null, pulse: null });
}

async function open(hash: string) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [], spacesLoad: "ready", engine, settings: view, active: undefined, waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

const card = () => document.querySelector<HTMLElement>(".lm-su-card")!;
const press = (key: string) => act(() => void fireEvent.keyDown(window, { key }));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  setWalk(() => undefined);
  useRun.setState({ phase: null, forced: null, review: false, last: null, busy: false, problem: "" });
  useVoice.setState({ status: null, why: "", loaded: false });
  useSetupData.setState({ spend: null, spendProblem: "", connections: null, twin: null, twinProblem: "", loaded: false });
  vi.mocked(api.isNotBuilt).mockImplementation((e: unknown): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.setTone).mockImplementation(async () => view);
  // the voice cannot be read unless a test says it can
  vi.mocked(api.voiceStatus).mockRejectedValue(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
  vi.mocked(daemon.request).mockRejectedValue(notFound());
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
});

describe("the setup", () => {
  it("greets, then asks one question at a time: the engine matrix, a planned cell saying why", async () => {
    await open("#setup/engine");
    expect(card().querySelector(".lm-su-hi")).toBeTruthy();
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: "Begin" })));
    expect(within(card()).getByRole("heading", { name: "Which account should I think with?" })).toBeTruthy();
    const key = within(card()).getByRole("button", { name: /OpenAI key/ });
    expect(key.getAttribute("aria-disabled")).toBe("true");
    expect(key.textContent).toContain(OPENAI_KEY_LATER);
    await act(async () => void fireEvent.click(key));
    expect(useWalk.getState().walk.a.engine.account).toBeUndefined();
  });

  it("decides for the person with the suggestion, and says it was Athena's pick", async () => {
    setWalk((w) => void (w.seen = true));
    await open("#setup/engine");
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: "Decide for me" })));
    await waitFor(() => expect(useWalk.getState().walk.a.engine.account).toBe("anthropic:plan"));
    expect(useWalk.getState().walk.how.engine.account).toBe("athena");
  });

  it("B gives the blueprint the whole stage and the pill brings the question back", async () => {
    setWalk((w) => void (w.seen = true));
    await open("#setup/engine");
    await press("b");
    expect(document.querySelector(".lm-su")!.hasAttribute("data-exposed")).toBe(true);
    const pill = screen.getByRole("button", { name: /Back to the question: Which account should I think with\?/ });
    await act(async () => void fireEvent.click(pill));
    expect(document.querySelector(".lm-su")!.hasAttribute("data-exposed")).toBe(false);
  });

  it("hears through the tone, stored once in the voice: the system service is planned with its reason, type only stores at once", async () => {
    setWalk((w) => {
      w.seen = true;
      w.done.engine = true;
      w.a.tone = { write: "default", style: { warmth: 2, brevity: 2, challenge: 2, initiative: 2 }, talk: "talk", voice: "af_heart", speech: { pace: 2, detail: 1, warmth: 1 } };
    });
    await open("#setup/tone");
    expect(within(card()).getByRole("heading", { name: "How should I hear you?" })).toBeTruthy();
    const system = within(card()).getByRole("button", { name: /speech service/ });
    expect(system.getAttribute("aria-disabled")).toBe("true");
    expect(system.textContent).toContain("Not built yet");
    expect(within(card()).getByRole("button", { name: /Your ChatGPT plan/ })).toBeTruthy();
    expect(card().textContent).toContain("Your choice is kept, and used once the voice can be read.");
    expect(card().textContent).toContain("Right Ctrl");

    vi.mocked(api.voiceStatus).mockClear();
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: /Type only/ })));
    // one call: the daemon's seam writes hearing into the voice (ADR 0096), and the voice is read again
    await waitFor(() => expect(api.setTone).toHaveBeenCalledWith({ hearing: { mode: "type", hold_key: "ControlRight" } }));
    expect(api.setVoice).not.toHaveBeenCalled();
    expect(daemon.request).not.toHaveBeenCalledWith("POST", "/settings/voice", expect.anything());
    await waitFor(() => expect(api.voiceStatus).toHaveBeenCalled());
  });

  it("offers voice's own download with its size stated before anything is fetched", async () => {
    vi.mocked(api.voiceStatus).mockResolvedValue(status);
    vi.mocked(api.installVoice).mockResolvedValue({ ...status, speak: { ...status.speak, state: "installing", progress: 0 } });
    setWalk((w) => {
      w.seen = true;
      w.done.engine = true;
      w.a.tone = { write: "default", style: { warmth: 2, brevity: 2, challenge: 2, initiative: 2 }, talk: "summaries" };
    });
    await open("#setup/tone");
    await waitFor(() => expect(within(card()).getByRole("button", { name: "Download 357 MB" })).toBeTruthy());
    // the voices are voice's own list: the two it has, not the prototype's four
    expect(within(card()).getAllByRole("button", { name: /George/ }).length).toBeGreaterThan(0);
    expect(within(card()).queryAllByRole("button", { name: /Bella/ })).toEqual([]);
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: "Download 357 MB" })));
    expect(api.installVoice).toHaveBeenCalledWith({ side: "speak", size_mb: 357 });
  });

  it("sums up: what is set, and the answers taken on trust listed to revisit", async () => {
    setWalk((w) => {
      w.seen = true;
      w.done.engine = true;
      w.a.engine = { account: "anthropic:plan", signin: "signed", test: "after", store: "signed" };
      w.how.engine = { account: "you", test: "assumed" };
    });
    await open("#setup/ready");
    expect(within(card()).getByText("Revisit later")).toBeTruthy();
    expect(card().textContent).toMatch(/Engine: /);
    expect((within(card()).getByRole("button", { name: "Start your first project" }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: "Start your first project" })));
    expect(window.location.hash).toBe("#start");
    expect(useMain.getState().route).toEqual({ view: "buildup", id: null });
  });
});

describe("the twin's channels (ADR 0097, through channels.ts)", () => {
  const twin = (samples: Sample[]): TwinDetail => ({ id: "tw_1", samples, pieces: [] }) as unknown as TwinDetail;
  const sample = (id: string, channel?: Sample["channel"]): Sample => ({ id, to: "", subject: "", date: "2026-12-20T10:00:00Z", words: 9, excerpt: `message ${id}`, suggest: true, picked: false, ...(channel ? { channel } : {}) }) as Sample;
  const gmail: Connection = { kind: "gmail", status: "connected", writes: false, account: "me@example.com" };

  /** What `GET /connectors` lists; the setup asks nothing else to learn which accounts are here. */
  function listed(...more: Connection[]) {
    vi.mocked(api.connections).mockResolvedValue([gmail, ...more]);
  }
  const onTwin = (a: Record<string, unknown>) =>
    setWalk((w) => {
      w.seen = true;
      w.done.engine = true;
      w.done.tone = true;
      w.a.twin = a as Walk["a"]["twin"];
    });

  it("offers the accounts GET /connectors lists: one it does not list says so, WhatsApp needs none", async () => {
    listed();
    onTwin({ channels: "chat" });
    await open("#setup/twin");
    const slack = await waitFor(() => {
      const b = within(card()).getByRole("button", { name: /Slack/ });
      expect(b.getAttribute("aria-disabled")).toBe("true");
      return b;
    });
    expect(slack.textContent).toContain("This app does not list that account");
    expect(within(card()).getByRole("button", { name: /WhatsApp/ }).getAttribute("aria-disabled")).toBeNull();
    expect(api.connectFlow).not.toHaveBeenCalled();
  });

  it("Slack connects with its user token; WhatsApp needs nothing and says its drafts are sent by hand", async () => {
    listed({ kind: "slack", status: "disconnected", writes: false });
    vi.mocked(api.connect).mockResolvedValue({ state: "done" });
    onTwin({ channels: "chat" });
    await open("#setup/twin");
    await waitFor(() => expect(within(card()).getByRole("button", { name: /WhatsApp/ }).getAttribute("aria-disabled")).toBeNull());
    expect(card().textContent).toContain("you copy it and send it yourself");
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: /Slack/ })));
    const token = within(card()).getByPlaceholderText("xoxp-…");
    await act(async () => void fireEvent.change(token, { target: { value: "slack-token-for-the-test" } }));
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: "Connect Slack" })));
    expect(api.connect).toHaveBeenCalledWith("slack", { key: "slack-token-for-the-test" });
    await waitFor(() => expect(useWalk.getState().walk.a.twin["chat.acct"]).toBe("slack"));
  });

  it("Slack's examples are what the person sent there, read by adding Slack to the twin", async () => {
    listed({ kind: "slack", status: "connected", writes: false, account: "alex" });
    vi.mocked(api.createTwin).mockResolvedValue(twin([]));
    vi.mocked(api.twin).mockResolvedValue(twin([]));
    vi.mocked(api.twinSay).mockResolvedValue(undefined);
    vi.mocked(api.twinChannel).mockResolvedValue(twin([sample("g1"), sample("k1", "slack"), sample("k2", "slack"), sample("k3", "slack")]));
    onTwin({ channels: "chat", "chat.acct": "slack" });
    await open("#setup/twin");
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: "Find my Slack messages" })));
    expect(api.twinChannel).toHaveBeenCalledWith("tw_1", "slack");
    await waitFor(() => expect(within(card()).getByText("message k1")).toBeTruthy());
    expect(within(card()).queryByText("message g1")).toBeNull();
  });

  it("WhatsApp learns from an exported chat: who is in it first, then the person's own messages", async () => {
    listed();
    const before = twin([sample("s1")]);
    const after = twin([sample("s1"), sample("w1", "whatsapp"), sample("w2", "whatsapp"), sample("w3", "whatsapp")]);
    let kept = false;
    vi.mocked(api.createTwin).mockResolvedValue(before);
    vi.mocked(api.twin).mockImplementation(async () => (kept ? after : before));
    vi.mocked(api.importChat).mockImplementation(async (_id, body) => {
      if (!body.me) return { names: ["Mara", "Sam"], messages: 42 };
      kept = true;
      return { names: ["Mara", "Sam"], messages: 42, chat: "chat_1", samples: 3 };
    });
    onTwin({ channels: "chat", "chat.acct": "whatsapp" });
    await open("#setup/twin");
    const file = new File(["20/12/2026, 10:00 - Sam: hi\n20/12/2026, 10:01 - Mara: hello"], "chat.txt", { type: "text/plain" });
    const input = card().querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(async () => void fireEvent.change(input, { target: { files: [file] } }));
    await waitFor(() => expect(within(card()).getByText("42 messages read.")).toBeTruthy());
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: /Sam/ })));
    expect(api.importChat).toHaveBeenCalledWith("tw_1", { text: expect.stringContaining("Sam: hi"), me: "Sam" });
    await waitFor(() => expect(within(card()).getByText("message w1")).toBeTruthy());
    expect(within(card()).queryByText("message s1")).toBeNull();
  });

  it("an export the daemon refuses shows its words, and nothing is kept", async () => {
    listed();
    vi.mocked(api.createTwin).mockResolvedValue(twin([]));
    vi.mocked(api.twin).mockResolvedValue(twin([]));
    vi.mocked(api.importChat).mockRejectedValue(new DaemonError(400, "bad_request", "this is not a chat exported from WhatsApp"));
    onTwin({ channels: "chat", "chat.acct": "whatsapp" });
    await open("#setup/twin");
    const input = card().querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(async () => void fireEvent.change(input, { target: { files: [new File(["x"], "chat.txt")] } }));
    await waitFor(() => expect(within(card()).getByRole("alert").textContent).toContain("this is not a chat exported from WhatsApp"));
    expect(api.twinSamples).not.toHaveBeenCalled();
  });
});

describe("her voice lines in the setup (voicelines)", () => {
  const speaking: VoiceStatus = { ...status, speak: { engine: "on_device", state: "ready" } };
  const talking = (detail: string, delivery: string) =>
    ({ ...view, tone: { ...view.tone, talking: { mode: "summaries", speed: 1, voice: "af_heart", detail, delivery } } }) as unknown as SettingsView;
  /** Every line she said while the test ran: its text and its voice line. */
  let said: { text: string; spoken: string }[] = [];
  let off: () => void = () => undefined;

  beforeEach(() => {
    resetVoiceStatus();
    resetReading();
    said = [];
    off = useWords.subscribe((s, before) => {
      if (s.seq !== before.seq) said.push({ text: s.full, spoken: spokenOf(s) });
    });
    vi.mocked(api.voiceStatus).mockResolvedValue(speaking);
    // the voice is read before the setup opens, as the shell reads it at boot
    useVoice.setState({ status: speaking, why: "", loaded: true });
    vi.mocked(api.say).mockImplementation(async (text) => new Blob([text], { type: "audio/wav" }));
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() }));
    vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
      setTimeout(() => this.onended?.(new Event("ended")), 5);
      return Promise.resolve();
    });
  });

  afterEach(() => {
    off();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function openTalking(hash: string, settings: SettingsView) {
    window.location.hash = hash;
    resetMain();
    useMain.setState({ spaces: [], spacesLoad: "ready", engine, settings, active: undefined, waiting: [] });
    await act(async () => {
      render(<Shell />);
    });
  }

  it("speaks the voice line once speaking is on, and shows the text whole", async () => {
    setWalk((w) => void (w.seen = true));
    await openTalking("#setup/engine", talking("short", "friendly"));
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    expect(vi.mocked(api.say).mock.calls.map((c) => c[0])).toEqual(["First, the engine, the account I think with."]);
    expect(document.querySelector(".lm-line")?.textContent).toContain("First, the engine. Hover an option to see where it goes.");
    expect(useReading.getState().heard).toBe("spoken");
    expect(screen.getByText("Said in short").getAttribute("title")).toContain("First, the engine, the account I think with.");
  });

  it("says as much as the tone's detail asks, in its delivery", async () => {
    setWalk((w) => void (w.seen = true));
    await openTalking("#setup/engine", talking("full", "warm"));
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    expect(vi.mocked(api.say).mock.calls.map((c) => c[0])).toEqual(["Let's begin with the engine, the account I think with."]);
    cleanup();
    vi.mocked(api.say).mockClear();
    resetReading();
    await openTalking("#setup/engine", talking("gist", "plain"));
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    expect(vi.mocked(api.say).mock.calls.map((c) => c[0])).toEqual(["First, the engine."]);
  });

  it("gives every line she says a voice line of its own, shorter than its text", async () => {
    setWalk((w) => void (w.seen = true));
    await openTalking("#setup/engine", talking("short", "friendly"));
    // she greets, decides the account for the person, and answers a suggestion from the dock
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: "Decide for me" })));
    await waitFor(() => expect(useWalk.getState().walk.a.engine.account).toBe("anthropic:plan"));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Why do you need an engine?" })));
    await waitFor(() => expect(said.length).toBeGreaterThanOrEqual(3));
    for (const line of said) {
      expect(line.spoken, line.text).not.toBe("");
      expect(line.spoken.length, line.text).toBeLessThanOrEqual(line.text.length);
    }
    expect(said.map((l) => l.spoken)).toContain("I have no model of my own. I think with the one you choose.");
  });
});
