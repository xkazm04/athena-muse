// What each control of Settings does, opened by its address in the whole window, over a mocked daemon. How the page
// itself finds and shows them: ask/ask.test.tsx.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { CandidateProbe, Connection, EngineStatus, Link, LiveStatus, SettingsView, SpaceSummary, VoiceStatus } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { parseHash, toHash } from "../../main/route";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { persistToSettings, setPrefsPersist, useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { paletteAt } from "../theme/clock";
import { useConnections } from "./accounts";
import { onSettingsEvent } from "./events";
import { useLinks } from "./links";
import { resetVoiceStatus, takeStatus, useVoiceStatus, voiceEvent } from "../voice/status";
import { useVoiceFiles } from "./voicefiles";
import { lookAfter } from "./testing/look";
import { option } from "./testing/option";

vi.mock("../../lib/api");
// people have their own tests; here they stand still
vi.mock("./people/item", async (real) => ({ ...(await real<object>()), usePeopleItem: () => ({ id: "people", title: "People", state: "ready", detail: () => null }) }));
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real(), "request", "requestBlob"));

const engine: EngineStatus = { engine: "claude_code", model: "claude-sonnet", key: "absent", simulated: false };

const OPENAI_NO_KEY = "No OpenAI key is kept: add one below.";
const view = (over: Partial<SettingsView> = {}): SettingsView =>
  ({
    look: { theme: "auto", type_scale: "standard", motion: "system", palette: "lumen" },
    locale: { locale: "en", dir: "ltr" },
    tone: {
      writing: { warmth: 2, brevity: 3, challenge: 2, initiative: 1 },
      talking: { mode: "text", speed: 1, detail: "short", delivery: "plain" },
      hearing: { mode: "type", hold_key: "ControlRight" },
    },
    manner: { length: "brief", warmth: "plain", challenge: "sometimes", checkins: "off" },
    memory: {},
    engine: "claude_code",
    source: "setting",
    local_only: false,
    keys: { meta: "absent", anthropic: "sealed", openai: "absent" },
    engines: [
      option("claude_code", { sign_in: "signed_in" }),
      option("codex", { provider: "OpenAI", sign_in: "signed_out", sign_in_reason: "Codex is signed out: run codex login." }),
      option("claude_api", { billing: "own_key", auth: "api_key", hosts: ["api.anthropic.com"] }),
      option("openai_api", { readiness: "no_key", reason: OPENAI_NO_KEY, billing: "own_key", auth: "api_key", provider: "OpenAI" }),
      option("scripted", { readiness: "simulated", billing: "none", destination: "device" }),
    ],
    data_dir: "athena-data",
    ...over,
  }) as SettingsView;

const voice: VoiceStatus = {
  hear: { engine: "off", state: "off" },
  speak: { engine: "on_device", state: "absent", size_mb: 357 },
  voice: "af_heart",
  voices: [{ id: "af_heart", label: "Heart" }],
  rate: 100,
};
const connections: Connection[] = [
  { kind: "gmail", status: "connected", writes: false, account: "me@example.test" },
  { kind: "notion", status: "disconnected", writes: false },
];
const space = { id: "spc_1", name: "Music channel", brief: "", apps: [], hue: 200, created: "", updated: "", counts: { episodes: 4, facts: 3 } } as SpaceSummary;

const preview: CandidateProbe = {
  ok: true,
  model: "claude-haiku",
  latency_ms: 0,
  engine: "claude_api",
  sent: { to: "Anthropic (api.anthropic.com)", credential: "your Anthropic key, sealed here", text: "Reply with the word ready.", framing: "", characters: 25, tokens: 7, cost: "under a cent", cost_usd: 0.0001, not_sent: "", left: false },
} as CandidateProbe;

/** Opens the window at the address, and there the control that has a view of its own. */
async function open(hash: string, control: string | null = null, settings = view()) {
  window.location.hash = hash;
  resetMain();
  vi.mocked(api.settings).mockResolvedValue(settings);
  useMain.setState({ spaces: [space], spacesLoad: "ready", engine, settings, active: undefined, waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
  // the page is loaded when it is first shown
  await waitFor(() => expect(document.querySelector(".lm-set-whole")).toBeTruthy(), { timeout: 15_000 });
  if (!control) return;
  await waitFor(() => expect(document.querySelector(`[data-open="${control}"]`)).toBeTruthy());
  await act(async () => void fireEvent.click(document.querySelector(`[data-open="${control}"]`)!));
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); // the row of her forms draws nothing here
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  for (const s of [useConnections, useLinks]) s.getState().reset();
  resetVoiceStatus();
  useVoiceFiles.setState({ files: null, deleted: false });
  vi.mocked(daemon.getConnection).mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
  vi.mocked(api.isNotBuilt).mockImplementation((e: unknown): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.engine).mockResolvedValue(engine);
  vi.mocked(api.usageSettings).mockResolvedValue([{ key: "notify_budget_pct", label: "", kind: "number", value: 80 }]);
  vi.mocked(api.voiceStatus).mockResolvedValue(voice);
  vi.mocked(api.connections).mockResolvedValue(connections);
  vi.mocked(api.links).mockResolvedValue([]);
  vi.mocked(api.engineModels).mockResolvedValue({ engine: "claude_api", models: [{ id: "claude-haiku", label: "Claude Haiku", default: true }], source: "provider" });
  vi.mocked(daemon.request).mockRejectedValue(new DaemonError(404, "bad_request", "Not Found"));
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
  setPrefsPersist(() => undefined);
});

describe("the routes", () => {
  it.each(["#settings", "#settings/engine", "#settings/people", "#settings/costs"])("%s round-trips", (hash) => expect(toHash(parseHash(hash))).toBe(hash));
});

describe("the engine", () => {
  it("shows why an engine cannot be chosen, and the sign-in of a plan", async () => {
    await open("#settings/engine", "engine");
    const row = screen.getByText("OpenAI API").closest("li")!;
    expect(row.textContent).toContain(OPENAI_NO_KEY);
    expect((within(row).getByRole("button", { name: "Choose" }) as HTMLButtonElement).disabled).toBe(true);
    const codex = screen.getByText("Codex").closest("li")!;
    expect(codex.textContent).toContain("Signed out");
    expect(codex.textContent).toContain("Codex is signed out: run codex login.");
  });

  it("previews a try first and says what a real one costs before anything is sent", async () => {
    vi.mocked(api.probeCandidate).mockResolvedValueOnce(preview).mockResolvedValueOnce({ ...preview, latency_ms: 640, reply: "ready", sent: { ...preview.sent, left: true } });
    await open("#settings/engine", "engine");
    const row = screen.getByText("Claude API").closest("li")!;
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Try" })));
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Show what a try sends" })));
    expect(api.probeCandidate).toHaveBeenLastCalledWith("claude_api", { model: "claude-haiku", preview: true });
    expect(row.textContent).toContain("What a try would send (nothing sent yet)");
    expect(row.textContent).toContain("Reply with the word ready.");
    expect(row.textContent).toContain("a real call billed to your key");
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Send it" })));
    expect(api.probeCandidate).toHaveBeenLastCalledWith("claude_api", { model: "claude-haiku" });
    expect(row.textContent).toContain("It answered on claude-haiku in 640 ms");
  });

  describe("with a model of the person's", () => {
    const MODELS = { engine: "claude_api" as const, source: "provider" as const, models: [{ id: "claude-sonnet", label: "Claude Sonnet", default: true }, { id: "claude-opus", label: "Claude Opus" }] };
    const row = () => screen.getByText("Claude API", { selector: ".lm-st-item b" }).closest("li")!;
    const tryIt = () => act(async () => void fireEvent.click(within(row()).getByRole("button", { name: "Try" })));
    const pick = (id: string) => act(async () => void fireEvent.change(within(row()).getByLabelText("Model"), { target: { value: id } }));

    it("chooses the model that was picked to try", async () => {
      vi.mocked(api.engineModels).mockResolvedValue(MODELS);
      vi.mocked(api.chooseEngine).mockResolvedValue(view({ engine: "claude_api", choice: "claude_api", model: "claude-opus", choice_model: "claude-opus" }));
      await open("#settings/engine", "engine");
      await tryIt();
      await pick("claude-opus");
      await act(async () => void fireEvent.click(within(row()).getByRole("button", { name: "Use claude-opus" })));
      expect(api.chooseEngine).toHaveBeenLastCalledWith("claude_api", undefined, "claude-opus");
      expect(document.querySelector(".lm-st-now")!.textContent).toContain("claude-opus");
    });

    it("chooses the engine's default as no model, so a newer default is followed", async () => {
      vi.mocked(api.engineModels).mockResolvedValue(MODELS);
      await open("#settings/engine", "engine");
      await tryIt();
      await act(async () => void fireEvent.click(within(row()).getByRole("button", { name: "Choose" })));
      expect(api.chooseEngine).toHaveBeenLastCalledWith("claude_api", undefined, undefined);
    });

    it("changes the model of the engine in use, and says one no longer offered", async () => {
      vi.mocked(api.engineModels).mockResolvedValue(MODELS);
      await open("#settings/engine", "engine", view({ engine: "claude_api", choice: "claude_api", model: "claude-old", choice_model: "claude-old" }));
      expect(within(row()).queryByRole("button", { name: /^(Choose|Use )/ })).toBeNull();
      await tryIt();
      expect((within(row()).getByLabelText("Model") as HTMLSelectElement).selectedOptions[0]!.textContent).toBe("claude-old (chosen, no longer offered)");
      expect(within(row()).queryByRole("button", { name: /^(Choose|Use )/ })).toBeNull();
      await pick("claude-sonnet");
      await act(async () => void fireEvent.click(within(row()).getByRole("button", { name: "Use claude-sonnet" })));
      expect(api.chooseEngine).toHaveBeenLastCalledWith("claude_api", undefined, undefined);
    });
  });

  it("offers to switch anyway when a project holds the switch", async () => {
    vi.mocked(api.chooseEngine).mockRejectedValueOnce(new DaemonError(409, "switch_held", "Music channel replays first: its last replay failed.")).mockResolvedValueOnce(view({ engine: "claude_api" }));
    await open("#settings/engine", "engine");
    const row = screen.getByText("Claude API").closest("li")!;
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Choose" })));
    expect(row.textContent).toContain("Music channel replays first");
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Switch anyway" })));
    expect(api.chooseEngine).toHaveBeenLastCalledWith("claude_api", true, undefined);
    expect(useMain.getState().settings?.engine).toBe("claude_api");
  });

  it("never shows a key back: it says where one rests, saves a new one and empties the field", async () => {
    vi.mocked(api.saveKey).mockResolvedValue(undefined as never);
    await open("#settings/engine", "keys");
    const row = screen.getByText("OpenAI", { selector: "b" }).closest("li")!;
    expect(row.textContent).toContain("No key kept.");
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Add a key" })));
    const input = within(row).getByLabelText("Your OpenAI key") as HTMLInputElement;
    expect(input.type).toBe("password");
    fireEvent.change(input, { target: { value: "sk-test-not-real" } });
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Save the key" })));
    expect(api.saveKey).toHaveBeenCalledWith("sk-test-not-real", "openai");
    expect(document.body.textContent).not.toContain("sk-test-not-real");
    const anthropic = screen.getByText("Anthropic", { selector: "b" }).closest("li")!;
    expect(anthropic.textContent).toContain("Sealed on this computer.");
    await act(async () => void fireEvent.click(within(anthropic).getByRole("button", { name: "Remove" })));
    expect(api.deleteKey).not.toHaveBeenCalled();
    expect(within(anthropic).getByRole("group", { name: "Remove the Anthropic key?" })).toBeTruthy();
  });
});

describe("the look", () => {
  it("offers three text sizes and sends the one chosen", async () => {
    vi.mocked(api.setLook).mockImplementation(async (b) => view({ look: lookAfter(view().look, b) }));
    await open("#settings/look");
    for (const name of [/^Standard/, /^Large(?!st)/]) expect(screen.getByRole("radio", { name })).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /^Largest/ })));
    expect(api.setLook).toHaveBeenLastCalledWith({ type_scale: "largest" });
    await waitFor(() => expect(screen.getByRole("radio", { name: /^Largest/ }).getAttribute("aria-checked")).toBe("true"));
  });

  it("paints a palette at once, and brings the stored one back when Athena refuses it", async () => {
    const persist = vi.fn().mockRejectedValue(new DaemonError(400, "bad_request", "That palette is not known here."));
    await open("#settings/look");
    setPrefsPersist(persist);
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /^Pearl/ })));
    expect(persist).toHaveBeenCalledWith({ palette: "pearl" });
    expect(screen.getByText(/That palette is not known here\./)).toBeTruthy();
    expect(useLocalPrefs.getState().session.palette).toBeUndefined();
  });

  it("leaves the light to their clock, and takes it back with the next palette chosen by hand", async () => {
    vi.mocked(api.setLook).mockImplementation(async (b) => view({ look: lookAfter(view().look, b) }));
    setPrefsPersist(persistToSettings);
    await open("#settings/look");
    const clock = () => screen.getByRole("radio", { name: /^By your clock/ });
    await act(async () => void fireEvent.click(clock()));
    expect(api.setLook).toHaveBeenLastCalledWith({ light_by: "clock" });
    expect(clock().getAttribute("aria-checked")).toBe("true");
    expect(document.querySelector("[data-lumen]")?.getAttribute("data-palette")).toBe(paletteAt(new Date()));
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /^Dune/ })));
    expect(api.setLook).toHaveBeenLastCalledWith({ palette: "dune", light_by: "hand" });
    expect(clock().getAttribute("aria-checked")).toBe("false");
  });

  it("draws as much as the person chose, at once", async () => {
    vi.mocked(api.setLook).mockImplementation(async (b) => view({ look: lookAfter(view().look, b) }));
    await open("#settings/look");
    const choice = screen.getByRole("radiogroup", { name: "Effects" });
    fireEvent.click(within(choice).getByRole("radio", { name: /^Light/ }));
    expect(document.documentElement.getAttribute("data-tier")).toBe("light");
    await waitFor(() => expect(api.setLook).toHaveBeenLastCalledWith({ effects: "light" }));
    await act(async () => void fireEvent.click(within(choice).getByRole("radio", { name: /^Full/ })));
    expect(document.documentElement.getAttribute("data-tier")).toBe("full");
  });

  it("offers Arabic as a draft, and the replies' place as the bar's chip keeps it", async () => {
    await open("#settings/look");
    const arabic = screen.getByRole("radio", { name: /العربية/ });
    expect(arabic.title).toContain("The Arabic is a first draft, waiting for a native speaker's review.");
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /Header/ })));
    expect(useLocalPrefs.getState().session.reply).toBe("header");
    expect(document.querySelector("[data-reply]")?.getAttribute("data-reply")).toBe("header");
  });
});

describe("voice, accounts and apps", () => {
  it("states a download's size before it starts, and starts it at that size", async () => {
    vi.mocked(api.installVoice).mockResolvedValue({ ...voice, speak: { engine: "on_device", state: "installing", progress: 10, size_mb: 357 } });
    await open("#settings/voice", "speak");
    expect(screen.getByText("Nothing is downloaded until you ask: 357 MB.")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Download 357 MB" })));
    expect(api.installVoice).toHaveBeenCalledWith({ side: "speak", size_mb: 357 });
  });

  it("follows the voice events while on the stage", async () => {
    await open("#settings/voice", "speak");
    await act(async () => onSettingsEvent({ type: "voice", voice: { ...voice, speak: { engine: "on_device", state: "ready", size_mb: 357 } } } as never));
    expect(screen.getByRole("button", { name: "Remove the download (357 MB)" })).toBeTruthy();
  });

  describe("the downloaded voice files", () => {
    const part = (state: LiveStatus["ears"]["state"], size_mb: number) => ({ state, size_mb, offered: true });
    const files = (ears: LiveStatus["ears"]["state"], quick = ears): LiveStatus => ({ ears: part(ears, 88), voice: part(quick, 99) });
    const row = () => document.querySelector('[data-open="voice_files"]');
    const press = async (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

    it("deletes both at their size, once it is said again, and says what is lost until then", async () => {
      vi.mocked(api.liveStatus).mockResolvedValue(files("ready"));
      vi.mocked(api.removeLive).mockResolvedValueOnce(files("absent", "ready")).mockResolvedValueOnce(files("absent"));
      await open("#settings/voice", "voice_files");
      await press("Delete 187 MB");
      expect(screen.getByText(/^In the welcome she then cannot hear you/)).toBeTruthy();
      expect(api.removeLive).not.toHaveBeenCalled();
      await press("Keep them");
      await press("Delete 187 MB");
      await press("Delete them");
      expect(vi.mocked(api.removeLive).mock.calls).toEqual([["ears"], ["voice"]]);
      expect(screen.getByText("They are deleted. The welcome asks before it downloads them again.")).toBeTruthy();
    });

    it("never stops a download by deleting: one that began meanwhile is left alone, and one that runs offers no button", async () => {
      vi.mocked(api.liveStatus).mockResolvedValueOnce(files("ready", "absent")).mockResolvedValue(files("ready", "installing"));
      await open("#settings/voice", "voice_files");
      await press("Delete 88 MB");
      await press("Delete them");
      expect(api.removeLive).not.toHaveBeenCalled();
      expect(screen.getByText(/^They are being downloaded/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^Delete/ })).toBeNull();
      await act(async () => voiceEvent({ type: "voice", live: files("ready") } as never));
      expect(screen.getByRole("button", { name: "Delete 187 MB" })).toBeTruthy();
    });

    it("says why they were not deleted, and is not there where nothing was downloaded", async () => {
      vi.mocked(api.liveStatus).mockResolvedValue(files("broken", "ready"));
      const why = "Its files are in use, so they were not removed. Try again.";
      vi.mocked(api.removeLive).mockRejectedValue(new DaemonError(503, "engine_unavailable", why));
      await open("#settings/voice", "voice_files");
      await press("Delete the files"); // a changed file has no size to name
      await press("Delete them");
      expect(screen.getByText(why)).toBeTruthy();
      cleanup();
      vi.mocked(api.liveStatus).mockResolvedValue(files("absent"));
      useVoiceFiles.setState({ files: null, deleted: false });
      await open("#settings/voice");
      await waitFor(() => expect(document.querySelector('[data-open="speak"]')).toBeTruthy());
      expect(row()).toBeNull();
    });
  });

  it("reads the window's one voice: the dock's read is the one Settings shows, and a choice here is what the dock knows", async () => {
    vi.mocked(api.voiceStatus).mockResolvedValue({ ...voice, speak: { engine: "on_device", state: "ready", size_mb: 357 } });
    await open("#settings/voice", "speak");
    expect(screen.getByRole("button", { name: "Remove the download (357 MB)" })).toBeTruthy();
    // one read for the whole window, not one for the dock and another for Settings
    expect(api.voiceStatus).toHaveBeenCalledTimes(1);
    // a voice event while Settings is open reaches both
    await act(async () => takeStatus({ ...voice, speak: { engine: "on_device", state: "installing", progress: 40, size_mb: 357 } }));
    expect(document.querySelector(".lm-set-whole")!.textContent).toMatch(/40/);
    // speaking off, chosen here, is what the read-out and hold to talk now know
    vi.mocked(api.setVoice).mockResolvedValue({ ...voice, speak: { engine: "off", state: "off" } });
    vi.mocked(api.setTone).mockResolvedValue(view());
    await act(async () => void fireEvent.click(within(screen.getByRole("radiogroup", { name: "Reading her words out" })).getByRole("radio", { name: /^Off/ })));
    expect(api.setVoice).toHaveBeenCalledWith({ speak: "off" });
    expect(useVoiceStatus.getState().status?.speak.engine).toBe("off");
  });

  it("shows each account with who is signed in, and says why WhatsApp has nothing to connect without asking for it", async () => {
    await open("#settings/accounts", "account.gmail");
    expect(screen.getAllByText("me@example.test").length).toBeGreaterThan(0);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Back" })));
    await act(async () => void fireEvent.click(document.querySelector('[data-open="account.whatsapp"]')!));
    // The window says it itself: asking for a WhatsApp sign-in is always refused, and logs an error.
    expect(screen.getByText("WhatsApp offers no way in for a personal account. Drop in a chat you exported instead.")).toBeTruthy();
    expect(api.connectFlow).not.toHaveBeenCalled();
  });

  it("adds an app as waiting and opens its card to sign", async () => {
    const added: Link = { id: "lnk_1", label: "Claude Desktop", state: "waiting", tools: ["projects_list"], created: "2026-12-22T09:00:00Z", card_id: "crd_9" };
    vi.mocked(api.addLink).mockResolvedValue(added);
    await open("#settings/links");
    fireEvent.change(screen.getByLabelText("Its name"), { target: { value: "Claude Desktop" } });
    vi.mocked(api.links).mockResolvedValue([added]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Add and sign" })));
    expect(api.addLink).toHaveBeenCalledWith({ label: "Claude Desktop", tools: ["projects_list", "cards_waiting", "show_report", "card_status"] });
    expect(screen.getByText("Waiting for you")).toBeTruthy();
  });
});

describe("connected apps", () => {
  it("offers the tools for the person's computers unticked", async () => {
    await open("#settings/links");
    for (const name of [/See your computers/, /Ask to connect a computer/, /Follow connecting/, /Message your other computer/, /Check a connection/])
      expect(screen.getByRole("checkbox", { name }).getAttribute("aria-checked")).toBe("false");
  });

  it("shows the command for Claude Code beside the other two, with Copy", async () => {
    const link: Link = { id: "lnk_1", label: "Claude", state: "active", tools: ["projects_list"], created: "2026-12-22T09:00:00Z" };
    vi.mocked(api.links).mockResolvedValue([link]);
    vi.mocked(api.linkConfig).mockResolvedValue({ claude_desktop: "{}", chatgpt: "[mcp]", claude_code: "claude mcp add athena" });
    await open("#settings/links");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "How to connect" })));
    expect(screen.getByText("claude mcp add athena")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Copy for/ }).map((b) => b.textContent)).toEqual(["Copy for Claude Desktop", "Copy for ChatGPT", "Copy for Claude Code"]);
  });
});

describe("data", () => {
  it("saves an export and says what it left out", async () => {
    vi.mocked(api.exportAll).mockResolvedValue({ manifest: { format: "athena-export", schema: 1, version: "0", exported: "2026-12-22T09:00:00Z", sections: { spaces: 1, memory: 7 }, left_out: [{ what: "Keys", why: "A key never leaves this computer." }] }, settings: {} as never, data: {} });
    const url = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL: url, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await open("#settings/data", "export");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save an export" })));
    expect(url).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
    expect(screen.getByText("Saved: 8 rows in 2 sections.")).toBeTruthy();
    expect(screen.getByText("A key never leaves this computer.")).toBeTruthy();
  });

  it("asks before erasing a project", async () => {
    await open("#settings/data", "erase");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Erase" })));
    expect(screen.getByRole("group", { name: "Erase Music channel?" }).textContent).toContain("the 7 things she remembers");
    expect(api.eraseSpace).not.toHaveBeenCalled();
  });
});
