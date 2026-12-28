import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { CandidateProbe, Connection, EngineStatus, GlobalSpend, LedgerPage, LedgerRow, Link, SettingsView, SpaceSummary, VoiceStatus } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { parseHash, toHash } from "../../main/route";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { ALL_FORMS } from "../meeting/forms";
import { persistToSettings, setPrefsPersist, useLocalPrefs } from "../prefs";
import { resetShell, useLayers } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { paletteAt } from "../theme/clock";
import { useConnections } from "./accounts";
import { useLedger } from "./costs";
import { onSettingsEvent } from "./events";
import { useLinks } from "./links";
import { useSpend } from "./spend";
import { resetVoiceStatus, takeStatus, useVoiceStatus } from "../voice/status";
import { lookAfter } from "./testing/look";
import { option } from "./testing/option";

vi.mock("../../lib/api");
// devices and people have their own tests; here they stand still
vi.mock("./devices/item", () => ({
  useDevicesItem: () => ({ id: "devices", title: "Devices", question: "", span: 3, state: "ready", glance: null, detail: () => null }),
}));
vi.mock("./people/item", () => ({
  usePeopleItem: () => ({ id: "people", title: "People", question: "", span: 4, state: "ready", glance: null, detail: () => null }),
}));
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

const spend: GlobalSpend = { month: "2026-12", spent_usd: 3.2, held_usd: 0, cost_estimated: true, month_usd: 10, metered: ["claude_api"], unmetered: [{ engine: "claude_code", why: "A plan is not billed per call." }] };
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
const ledger: LedgerPage = {
  rows: [{ id: 1, ts: "2026-12-20T10:00:00Z", surface: "turn", space_id: "spc_1", engine: "claude_api", model: "claude-haiku", input_tokens: 1200, output_tokens: 300, cost_usd: 0.004, cost_estimated: true, latency_ms: 812, ok: true }],
  totals: { calls: 1, cost_usd: 0.004, cost_estimated: true },
  months: [{ month: new Date().toISOString().slice(0, 7), calls: 1, cost_usd: 0.004, cost_estimated: true }],
};
const space = { id: "spc_1", name: "Music channel", brief: "", apps: [], hue: 200, created: "", updated: "", counts: { episodes: 4, facts: 3 } } as SpaceSummary;

const preview: CandidateProbe = {
  ok: true,
  model: "claude-haiku",
  latency_ms: 0,
  engine: "claude_api",
  sent: { to: "Anthropic (api.anthropic.com)", credential: "your Anthropic key, sealed here", text: "Reply with the word ready.", framing: "", characters: 25, tokens: 7, cost: "under a cent", cost_usd: 0.0001, not_sent: "", left: false },
} as CandidateProbe;

async function open(hash: string, settings = view()) {
  window.location.hash = hash;
  resetMain();
  vi.mocked(api.settings).mockResolvedValue(settings);
  useMain.setState({ spaces: [space], spacesLoad: "ready", engine, settings, active: undefined, waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
  // the stage opens the address's item once the shell has cleared the layers
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

const panel = (name: string) => screen.getByRole("region", { name: new RegExp(`^${name}$`) });

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); // the row of her forms draws nothing here
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  for (const s of [useSpend, useConnections, useLinks, useLedger]) s.getState().reset();
  resetVoiceStatus();
  vi.mocked(daemon.getConnection).mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
  vi.mocked(api.isNotBuilt).mockImplementation((e: unknown): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.engine).mockResolvedValue(engine);
  vi.mocked(api.globalSpend).mockResolvedValue(spend);
  vi.mocked(api.usageSettings).mockResolvedValue([{ key: "notify_budget_pct", label: "", kind: "number", value: 80 }]);
  vi.mocked(api.voiceStatus).mockResolvedValue(voice);
  vi.mocked(api.connections).mockResolvedValue(connections);
  vi.mocked(api.links).mockResolvedValue([]);
  vi.mocked(api.ledger).mockResolvedValue(ledger);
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

  it("shows every setting on the overview, each with where it stands", async () => {
    await open("#settings");
    for (const name of ["Engine", "Monthly cap", "Look and language", "Manner", "Voice", "Accounts", "Connected apps", "Costs", "Your data"]) expect(panel(name)).toBeTruthy();
    expect(within(panel("Engine")).getByText("Claude Code")).toBeTruthy();
    expect(within(panel("Engine")).getByText("Set")).toBeTruthy();
    expect(within(panel("Monthly cap")).getByText("$3.20")).toBeTruthy();
  });

  it("opens an item from its address, and Escape goes back to every setting", async () => {
    await open("#settings/engine");
    expect(useLayers.getState().focused).toBe("engine");
    expect(screen.getByRole("heading", { level: 1, name: "Which engine runs her turns?" })).toBeTruthy();
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(useLayers.getState().focused).toBeNull();
    expect(window.location.hash).toBe("#settings");
  });

  it("names a setting it does not have", async () => {
    await open("#settings/nope");
    expect(screen.getByRole("heading", { level: 1, name: /There is no setting called “nope”/ })).toBeTruthy();
  });
});

describe("the engine", () => {
  it("shows why an engine cannot be chosen, and the sign-in of a plan", async () => {
    await open("#settings/engine");
    const row = screen.getByText("OpenAI API").closest("li")!;
    expect(row.textContent).toContain(OPENAI_NO_KEY);
    expect((within(row).getByRole("button", { name: "Choose" }) as HTMLButtonElement).disabled).toBe(true);
    const codex = screen.getByText("Codex").closest("li")!;
    expect(codex.textContent).toContain("Signed out");
    expect(codex.textContent).toContain("Codex is signed out: run codex login.");
  });

  it("previews a try first and says what a real one costs before anything is sent", async () => {
    vi.mocked(api.probeCandidate).mockResolvedValueOnce(preview).mockResolvedValueOnce({ ...preview, latency_ms: 640, reply: "ready", sent: { ...preview.sent, left: true } });
    await open("#settings/engine");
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
      await open("#settings/engine");
      await tryIt();
      await pick("claude-opus");
      await act(async () => void fireEvent.click(within(row()).getByRole("button", { name: "Use claude-opus" })));
      expect(api.chooseEngine).toHaveBeenLastCalledWith("claude_api", undefined, "claude-opus");
      expect(document.querySelector(".lm-st-now")!.textContent).toContain("claude-opus");
    });

    it("chooses the engine's default as no model, so a newer default is followed", async () => {
      vi.mocked(api.engineModels).mockResolvedValue(MODELS);
      await open("#settings/engine");
      await tryIt();
      await act(async () => void fireEvent.click(within(row()).getByRole("button", { name: "Choose" })));
      expect(api.chooseEngine).toHaveBeenLastCalledWith("claude_api", undefined, undefined);
    });

    it("changes the model of the engine in use, and says one no longer offered", async () => {
      vi.mocked(api.engineModels).mockResolvedValue(MODELS);
      await open("#settings/engine", view({ engine: "claude_api", choice: "claude_api", model: "claude-old", choice_model: "claude-old" }));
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
    await open("#settings/engine");
    const row = screen.getByText("Claude API").closest("li")!;
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Choose" })));
    expect(row.textContent).toContain("Music channel replays first");
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Switch anyway" })));
    expect(api.chooseEngine).toHaveBeenLastCalledWith("claude_api", true, undefined);
    expect(useMain.getState().settings?.engine).toBe("claude_api");
  });

  it("never shows a key back: it says where one rests, saves a new one and empties the field", async () => {
    vi.mocked(api.saveKey).mockResolvedValue(undefined as never);
    await open("#settings/engine");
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

describe("the cap, the look and the manner", () => {
  it("sets the monthly cap and shows a refusal beside it", async () => {
    vi.mocked(api.setGlobalSpend).mockResolvedValueOnce({ ...spend, month_usd: 20 }).mockRejectedValueOnce(new DaemonError(400, "bad_request", "The cap must be more than nothing."));
    await open("#settings/spend");
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /\$20/ })));
    expect(api.setGlobalSpend).toHaveBeenCalledWith(20);
    expect(useSpend.getState().value?.month_usd).toBe(20);
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /No cap/ })));
    expect(screen.getByText(/The cap must be more than nothing\./)).toBeTruthy();
  });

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

  it("offers every form of hers at once, and says when Athena refuses one", async () => {
    vi.mocked(api.setLook)
      .mockImplementationOnce(async (b) => view({ look: lookAfter(view().look, b) }))
      .mockRejectedValueOnce(new DaemonError(400, "bad_request", "That form is not known here."));
    await open("#settings/look", view({ look: { ...view().look, form: "flock" } }));
    const forms = screen.getByRole("radiogroup", { name: "Her form" });
    expect(within(forms).getAllByRole("radio")).toHaveLength(ALL_FORMS.length);
    const seat = (name: RegExp) => within(forms).getByRole("radio", { name });
    await act(async () => void fireEvent.click(seat(/^Flock/)));
    expect(api.setLook).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(seat(/^Frost/)));
    expect(api.setLook).toHaveBeenLastCalledWith({ form: "frost" });
    expect(seat(/^Frost/).getAttribute("aria-checked")).toBe("true");
    // after a refusal the settings are read again: they hold the form that was kept
    vi.mocked(api.settings).mockResolvedValue(view({ look: { ...view().look, form: "frost" } }));
    await act(async () => void fireEvent.click(seat(/^Ink/)));
    expect(screen.getByText(/That form is not known here\./)).toBeTruthy();
    expect(seat(/^Frost/).getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the name she calls them by, and takes it away again", async () => {
    vi.mocked(api.setPerson).mockImplementation(async (b) => view({ person: { name: b.name } }));
    await open("#settings/manner");
    const name = () => screen.getByRole("textbox", { name: "Your name" });
    const keep = () => screen.getByRole("button", { name: "Keep it" });
    expect(keep().hasAttribute("disabled")).toBe(true);
    fireEvent.change(name(), { target: { value: " Alex " } });
    await act(async () => void fireEvent.click(keep()));
    expect(api.setPerson).toHaveBeenLastCalledWith({ name: "Alex" });
    expect((name() as HTMLInputElement).value).toBe("Alex");
    fireEvent.change(name(), { target: { value: "" } });
    await act(async () => void fireEvent.click(keep()));
    expect(api.setPerson).toHaveBeenLastCalledWith({ name: "" });
  });

  it("offers Arabic as a draft, and the replies' place as the bar's chip keeps it", async () => {
    await open("#settings/look");
    const arabic = screen.getByRole("radio", { name: /العربية/ });
    expect(arabic.textContent).toContain("The Arabic is a first draft, waiting for a native speaker's review.");
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /Header/ })));
    expect(useLocalPrefs.getState().session.reply).toBe("header");
    expect(document.querySelector("[data-reply]")?.getAttribute("data-reply")).toBe("header");
  });

  it("keeps a style only when asked, after the sample shows it", async () => {
    vi.mocked(api.setTone).mockImplementation(async (b) => view({ tone: { ...view().tone, writing: { ...view().tone.writing, ...b.writing } } }));
    await open("#settings/manner");
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /Straight talker/ })));
    expect(api.setTone).not.toHaveBeenCalled();
    expect(screen.getByText("Not kept yet")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Keep this style" })));
    expect(api.setTone).toHaveBeenCalledWith({ writing: { warmth: 1, brevity: 4, challenge: 4, initiative: 2 } });
  });
});

describe("voice, accounts and apps", () => {
  it("states a download's size before it starts, and starts it at that size", async () => {
    vi.mocked(api.installVoice).mockResolvedValue({ ...voice, speak: { engine: "on_device", state: "installing", progress: 10, size_mb: 357 } });
    await open("#settings/voice");
    expect(screen.getByText("Nothing is downloaded until you ask: 357 MB.")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Download 357 MB" })));
    expect(api.installVoice).toHaveBeenCalledWith({ side: "speak", size_mb: 357 });
  });

  it("follows the voice events while on the stage", async () => {
    await open("#settings/voice");
    await act(async () => onSettingsEvent({ type: "voice", voice: { ...voice, speak: { engine: "on_device", state: "ready", size_mb: 357 } } } as never));
    expect(screen.getByRole("button", { name: "Remove the download (357 MB)" })).toBeTruthy();
  });

  it("reads the window's one voice: the dock's read is the one Settings shows, and a choice here is what the dock knows", async () => {
    vi.mocked(api.voiceStatus).mockResolvedValue({ ...voice, speak: { engine: "on_device", state: "ready", size_mb: 357 } });
    await open("#settings/voice");
    expect(screen.getByRole("button", { name: "Remove the download (357 MB)" })).toBeTruthy();
    // one read for the whole window, not one for the dock and another for Settings
    expect(api.voiceStatus).toHaveBeenCalledTimes(1);
    // a voice event while Settings is open reaches both
    await act(async () => takeStatus({ ...voice, speak: { engine: "on_device", state: "installing", progress: 40, size_mb: 357 } }));
    expect(within(panel("Voice")).getByText(/40/)).toBeTruthy();
    // speaking off, chosen here, is what the read-out and hold to talk now know
    vi.mocked(api.setVoice).mockResolvedValue({ ...voice, speak: { engine: "off", state: "off" } });
    vi.mocked(api.setTone).mockResolvedValue(view());
    await act(async () => void fireEvent.click(within(screen.getByRole("radiogroup", { name: "Reading her words out" })).getByRole("radio", { name: /^Off/ })));
    expect(api.setVoice).toHaveBeenCalledWith({ speak: "off" });
    expect(useVoiceStatus.getState().status?.speak.engine).toBe("off");
  });

  it("lists the accounts, and says why WhatsApp has nothing to connect without asking for it", async () => {
    await open("#settings/accounts");
    expect(screen.getByText("me@example.test")).toBeTruthy();
    // The window says it itself: asking for a WhatsApp sign-in is always refused, and logs an error.
    await waitFor(() => expect(screen.getByText("WhatsApp offers no way in for a personal account. Drop in a chat you exported instead.")).toBeTruthy());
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

describe("costs and data", () => {
  it("shows the ledger by month and call, estimates marked", async () => {
    await open("#settings/costs");
    expect(screen.getAllByText("$0.004 est.").length).toBeGreaterThan(0);
    expect(screen.getByText("1,200 / 300")).toBeTruthy();
    expect(screen.getByText("812 ms")).toBeTruthy();
  });

  it("marks a call that failed, and not one the person's next step overtook", async () => {
    const row: LedgerRow = { id: 1, ts: "2026-12-26T02:51:43Z", surface: "design", space_id: "", engine: "claude_code", model: "sonnet", cost_estimated: true, latency_ms: 18000, ok: false };
    const overtaken = { ...row, error: "Your next step made this unnecessary.", error_code: { code: "lab.overtaken", values: {} } };
    vi.mocked(api.ledger).mockResolvedValue({ rows: [overtaken, { ...row, id: 2, error: "It timed out." }], totals: { calls: 2, cost_usd: 0, cost_estimated: false }, months: [] });
    await open("#settings/costs");
    expect(screen.getByText("It timed out.").closest("tr")!.hasAttribute("data-failed")).toBe(true);
    expect(screen.getByText("Your next step made this unnecessary.").closest("tr")!.hasAttribute("data-failed")).toBe(false);
  });

  it("says of a month on a plan that nothing was billed, with the plan use apart", async () => {
    const month = new Date().toISOString().slice(0, 7);
    const planned = { calls: 3, cost_usd: 0, cost_estimated: false, unpriced: 0, plan_calls: 3, plan_usd: 1.25 };
    vi.mocked(api.ledger).mockResolvedValue({ rows: [], totals: planned, months: [{ month, ...planned }] });
    await open("#settings/costs");
    expect(screen.getAllByText("Nothing billed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("plan use worth $1.25 at list prices").length).toBeGreaterThan(0);
    expect(screen.getByText("Every project, 3 calls so far: Nothing billed, plan use worth $1.25 at list prices.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("$0.00");
  });

  it("reads as near the cap from the share the person set for budgets", async () => {
    vi.mocked(api.usageSettings).mockResolvedValue([{ key: "notify_budget_pct", label: "", kind: "number", value: 30 }]);
    await open("#settings");
    expect(within(panel("Monthly cap")).getByText("Near the cap")).toBeTruthy();
  });

  it("says why a read failed, and reads again", async () => {
    vi.mocked(api.globalSpend).mockRejectedValueOnce(new DaemonError(503, "engine_unavailable", "The ledger could not be read."));
    await open("#settings");
    const cap = panel("Monthly cap");
    expect(within(cap).getByRole("alert").textContent).toContain("The ledger could not be read.");
    await act(async () => void fireEvent.click(within(cap).getByRole("button", { name: "Try again" })));
    expect(within(panel("Monthly cap")).getByText("$3.20")).toBeTruthy();
  });

  it("saves an export and says what it left out", async () => {
    vi.mocked(api.exportAll).mockResolvedValue({ manifest: { format: "athena-export", schema: 1, version: "0", exported: "2026-12-22T09:00:00Z", sections: { spaces: 1, memory: 7 }, left_out: [{ what: "Keys", why: "A key never leaves this computer." }] }, settings: {} as never, data: {} });
    const url = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL: url, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await open("#settings/data");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save an export" })));
    expect(url).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
    expect(screen.getByText("Saved: 8 rows in 2 sections.")).toBeTruthy();
    expect(screen.getByText("A key never leaves this computer.")).toBeTruthy();
  });

  it("asks before erasing a project", async () => {
    await open("#settings/data");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Erase" })));
    expect(screen.getByRole("group", { name: "Erase Music channel?" }).textContent).toContain("the 7 things she remembers");
    expect(api.eraseSpace).not.toHaveBeenCalled();
  });
});

describe("Think lab", () => {
  const lab = (over: Record<string, unknown> = {}) =>
    [
      { key: "pictures_generator", label: "", kind: "choice", value: "none", choices: ["none", "openai"] },
      { key: "lab_pictures", label: "", kind: "flag", value: true },
      { key: "lab_lookups_max", label: "", kind: "number", value: 3, min: 0, max: 10 },
      { key: "lab_ahead", label: "", kind: "flag", value: true },
    ].map((s) => (s.key in over ? { ...s, value: over[s.key] } : s)) as never;
  beforeEach(() => vi.mocked(api.usageSettings).mockResolvedValue(lab()));

  it("says what she may do for a design, and shows only the settings this daemon has", async () => {
    await open("#settings/lab");
    expect(screen.getByRole("heading", { level: 1, name: "What may Athena do while you design?" })).toBeTruthy();
    expect(screen.queryByText("Drafts that wait for you, at most; 0 for no limit")).toBeNull();
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(within(panel("Think lab")).getByText("2 of 3")).toBeTruthy();
  });

  it("sends what was chosen, and keeps a number that was refused as it was typed", async () => {
    await open("#settings/lab");
    vi.mocked(api.setUsageSetting).mockResolvedValueOnce(lab({ pictures_generator: "openai" }));
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "OpenAI" })));
    expect(api.setUsageSetting).toHaveBeenCalledWith("pictures_generator", "openai");
    vi.mocked(api.setUsageSetting).mockRejectedValueOnce(new DaemonError(400, "bad_request", "This is not a number she can use."));
    const most = screen.getByRole<HTMLInputElement>("spinbutton");
    fireEvent.change(most, { target: { value: "7" } });
    await act(async () => void fireEvent.submit(most.closest("form")!));
    expect(screen.getByRole("alert").textContent).toContain("This is not a number she can use.");
    expect(most.value).toBe("7");
  });
});
