// The three versions in the whole window, over a mocked daemon: the same settings in each, changed where they stand,
// found by everyday words, refused in the daemon's own words, and reached by their address.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { SettingsView, UsageSetting } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { DaemonError } from "../../../lib/daemon";
import { Shell } from "../../../main/App";
import { resetMain, useMain } from "../../../main/store";
import { herIn } from "../../her/testing/quiet";
import { setLocale } from "../../locale/t";
import { useLocalPrefs } from "../../prefs";
import { useConnections } from "../../settings/accounts";
import { useLabSettings } from "../../settings/lab";
import { useLinks } from "../../settings/links";
import { option } from "../../settings/testing/option";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { resetVoiceStatus } from "../../voice/status";
import { type New, useProto } from "../kind";
import { useKeptSettings } from "./lately";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real(), "request", "requestBlob"));

const view = (over: Partial<SettingsView> = {}): SettingsView =>
  ({
    look: { theme: "auto", type_scale: "standard", motion: "system", effects: "auto", palette: "lumen" },
    locale: { locale: "en", dir: "ltr" },
    tone: { writing: { warmth: 2, brevity: 3, challenge: 2, initiative: 1 }, talking: { mode: "text", speed: 1, detail: "short", delivery: "plain" }, hearing: { mode: "type", hold_key: "ControlRight" } },
    manner: { length: "brief", warmth: "plain", challenge: "sometimes", checkins: "off" },
    memory: {},
    engine: "claude_code",
    source: "setting",
    local_only: false,
    keys: { meta: "absent", anthropic: "sealed", openai: "absent" },
    engines: [option("claude_code", { sign_in: "signed_in" }), option("scripted", { readiness: "simulated", billing: "none", destination: "device" })],
    data_dir: "athena-data",
    ...over,
  }) as SettingsView;

const NIGHT: UsageSetting[] = [
  { key: "night_from_hour", label: "Night work starts", kind: "number", value: 22, default: 22, min: 0, max: 23, unit: "o'clock" },
  { key: "night_until_hour", label: "Night work ends", kind: "number", value: 7, default: 7, min: 0, max: 23, unit: "o'clock" },
  { key: "night_max_runs", label: "Runs in a night", kind: "number", value: 3, default: 3, min: 1, max: 20 },
  { key: "keep_awake", label: "Keep awake", kind: "choice", value: "ask", default: "ask", choices: ["ask", "yes", "no"] },
  { key: "notices", label: "Notices", kind: "flag", value: true, default: true },
  { key: "brand_new", label: "Something this window has no words for", kind: "flag", value: false, default: false },
];

async function open(kind: New, hash = "#settings", settings = view()) {
  window.location.hash = hash;
  resetMain();
  act(() => useProto.getState().choose("settings", kind));
  vi.mocked(api.settings).mockResolvedValue(settings);
  useMain.setState({ spaces: [], spacesLoad: "ready", settings, active: undefined, waiting: [], engine: { engine: "claude_code", model: "", key: "absent", simulated: false } });
  await act(async () => void render(<Shell />));
  // the page itself is loaded when it is first shown
  await waitFor(() => expect(document.querySelector(".lm-pps")).toBeTruthy(), { timeout: 15_000 });
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
}
const press = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const type = (el: HTMLElement, value: string) => act(async () => void fireEvent.change(el, { target: { value } }));
const escape = () => act(async () => void fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" }));
const row = (id: string) => document.querySelector<HTMLElement>(`[data-id="${id}"]`)!;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  useKeptSettings.setState({ seen: {}, changes: [] });
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  for (const s of [useConnections, useLinks, useLabSettings]) s.getState().reset();
  resetVoiceStatus();
  herIn("home");
  vi.mocked(daemon.getConnection).mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
  vi.mocked(daemon.request).mockRejectedValue(new DaemonError(404, "bad_request", "Not Found"));
  vi.mocked(api.isNotBuilt).mockImplementation((e: unknown): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.usageSettings).mockResolvedValue(NIGHT);
  vi.mocked(api.voiceStatus).mockResolvedValue({ hear: { engine: "off", state: "off" }, speak: { engine: "off", state: "off" }, voice: "", voices: [], rate: 100 });
  vi.mocked(api.connections).mockResolvedValue([{ kind: "gmail", status: "connected", writes: false, account: "me@example.test" }]);
  vi.mocked(api.links).mockResolvedValue([]);
  vi.mocked(api.peopleProjects).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
  act(() => useProto.getState().choose("settings", "now"));
});

describe("Ask", () => {
  const field = () => screen.getByRole("textbox", { name: "What do you want to change?" });

  it("answers with the control itself, and changes it there", async () => {
    vi.mocked(api.setUsageSetting).mockResolvedValue(NIGHT.map((s) => (s.key === "keep_awake" ? { ...s, value: "yes" } : s)));
    await open("one");
    await type(field(), "keep the laptop awake");
    const choice = await screen.findByRole("radiogroup", { name: "Keep the computer awake while she works" });
    await press(within(choice).getByRole("radio", { name: /Yes/ }));
    expect(api.setUsageSetting).toHaveBeenCalledWith("keep_awake", "yes");
    await waitFor(() => expect(screen.getByText(/She comes with Ask me\./)).toBeTruthy());
    act(() => field().focus());
    await escape();
    expect((field() as HTMLInputElement).value).toBe(""); // first the question goes, the page stays
  });

  it("shows what stands in the same part under the answer, live, and how much of what fits is where", async () => {
    vi.mocked(api.setUsageSetting).mockResolvedValue(NIGHT);
    await open("one");
    await type(field(), "keep the laptop awake");
    const near = await screen.findByRole("region", { name: "At night" });
    expect([...near.querySelectorAll("[data-id]")].map((x) => x.getAttribute("data-id"))).toEqual(["night_from_hour", "night_until_hour", "night_max_runs"]);
    await press(within(near).getByRole("button", { name: "More: Work at night begins at" }));
    await waitFor(() => expect(api.setUsageSetting).toHaveBeenCalledWith("night_from_hour", 23));
    expect(screen.getByRole("button", { name: /^What she does alone/ }).textContent).toContain("1 here");
  });

  it("says a refusal beside the control, in the daemon's words, and what stands is shown again", async () => {
    vi.mocked(api.setUsageSetting).mockRejectedValue(new DaemonError(400, "bad_request", "Not while a night is running."));
    await open("one");
    await type(field(), "limits and budgets");
    const flag = await screen.findByRole("switch", { name: "Tell you about limits and budgets" });
    await press(flag);
    expect(await screen.findByText("Not while a night is running.")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Tell you about limits and budgets" }).getAttribute("aria-checked")).toBe("true");
  });

  it("offers to ask her when nothing is called that", async () => {
    await open("one");
    await type(field(), "elephants");
    expect(await screen.findByText("No setting is called that.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask Athena" })).toBeTruthy();
    // and the whole map stays, to look in
    expect(screen.getByRole("button", { name: /^At night/ })).toBeTruthy();
  });

  it("says what is missing, what changed since the last look, and puts it back", async () => {
    useKeptSettings.setState({ seen: { notices: "false" }, changes: [] });
    vi.mocked(api.setUsageSetting).mockResolvedValue(NIGHT);
    await open("one");
    expect(await screen.findByText("1 thing is missing.")).toBeTruthy(); // her engine is chosen; the name is not told
    const told = (await screen.findByText(/it was Off/)).closest("li")!;
    await press(within(told).getByRole("button", { name: "Put it back" }));
    expect(api.setUsageSetting).toHaveBeenCalledWith("notices", false);
  });

  it("opens a group over the page, and Escape takes it away", async () => {
    await open("one");
    await press(screen.getByRole("button", { name: /^What she does alone/ }));
    expect(screen.getByRole("heading", { level: 2, name: "What she does alone" })).toBeTruthy();
    expect(window.location.hash).toBe("#settings/lab");
    expect(row("brand_new").textContent).toContain("Something this window has no words for");
    await escape();
    expect(window.location.hash).toBe("#settings");
    expect(field()).toBeTruthy();
  });
});

describe("Rooms", () => {
  it("goes in by a door, keeps the press of a number together, and comes out again", async () => {
    vi.mocked(api.setUsageSetting).mockResolvedValue(NIGHT.map((s) => (s.key === "night_max_runs" ? { ...s, value: 5 } : s)));
    await open("two");
    await press(screen.getByRole("button", { name: /^What she does alone/ }));
    const more = screen.getByRole("button", { name: "More: Runs of agents in one night, at most" });
    await press(more);
    await press(more);
    await waitFor(() => expect(api.setUsageSetting).toHaveBeenCalledWith("night_max_runs", 5));
    expect(api.setUsageSetting).toHaveBeenCalledTimes(1);
    await escape();
    expect(document.querySelector(".lm-pps-room")).toBeNull();
  });

  it("keeps every door at hand inside a room, the open one marked, and lights the part that was pressed", async () => {
    await open("two", "#settings/lab");
    const doors = screen.getByRole("navigation", { name: "The rooms of Settings" });
    expect(within(doors).getAllByRole("button")).toHaveLength(6);
    expect(within(doors).getByRole("button", { current: "page" }).textContent).toBe("What she does alone");
    const parts = screen.getByRole("list", { name: "In this room" });
    await press(within(parts).getByRole("button", { name: "New" }));
    expect(within(parts).getByRole("button", { current: true }).textContent).toBe("New");
    await press(within(doors).getByRole("button", { name: "How it looks" }));
    expect(screen.getByRole("heading", { level: 2, name: "How it looks" })).toBeTruthy();
    expect(window.location.hash).toBe("#settings/look");
    await escape(); // out of the rooms, not into the one before
    expect(window.location.hash).toBe("#settings");
  });

  it("finds across all rooms", async () => {
    await open("two");
    await type(screen.getByRole("searchbox", { name: "Find a setting" }), "night");
    expect(await screen.findByRole("heading", { name: /settings for “night”/ })).toBeTruthy();
    expect(row("night_from_hour").textContent).toContain("Work at night begins at");
  });

  it("refuses a number out of its range before it is sent", async () => {
    await open("two", "#settings/lab");
    const field = within(row("night_max_runs")).getByRole("textbox");
    fireEvent.focus(field);
    await type(field, "99");
    await act(async () => void fireEvent.blur(field));
    expect(screen.getByText("It takes 1 to 20.")).toBeTruthy();
    expect(api.setUsageSetting).not.toHaveBeenCalled();
  });

  it("opens an item of one control as the whole page, from its address", async () => {
    await open("two", "#settings/links");
    expect(await screen.findByRole("heading", { level: 2, name: "Connected apps" })).toBeTruthy();
  });
});

describe("In words", () => {
  it("says how she works, and changes a word in its sentence", async () => {
    vi.mocked(api.setLocalOnly).mockResolvedValue(view({ local_only: true }));
    await open("three");
    const word = await screen.findByRole("button", { name: /^Keep everything on this computer/ });
    expect(word.closest(".lm-pps-line3")!.textContent).toBe("What you tell her may leave this computer.");
    await press(word);
    await press(screen.getByRole("radio", { name: "stays on this computer" }));
    expect(api.setLocalOnly).toHaveBeenCalledWith(true);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Keep everything on this computer/ }).closest(".lm-pps-line3")!.textContent).toBe("What you tell her stays on this computer."));
  });

  it("gives what is not as she comes a sentence of its own, and leaves out what this Athena does not have", async () => {
    vi.mocked(api.usageSettings).mockResolvedValue([...NIGHT, { key: "run_tail_lines", label: "", kind: "number", value: 80, default: 40, min: 10, max: 400 }]);
    await open("three");
    expect((await screen.findByRole("button", { name: /^Lines kept of a check that failed/ })).closest(".lm-pps-line3")!.textContent).toBe("Lines kept of a check that failed: 80.");
    expect(document.body.textContent).not.toContain("On the web she");
  });

  it("reads in Arabic with every word in its place", async () => {
    setLocale("ar");
    await open("three", "#settings", view({ locale: { locale: "ar", dir: "rtl" } } as Partial<SettingsView>));
    const said = [...document.querySelectorAll(".lm-pps-line3")].map((p) => p.textContent);
    expect(said).toContain("ما تقوله لها قد يغادر هذا الحاسوب.");
    expect(said.join()).not.toMatch(/[{}]/);
  });

  it("opens its finer things over the page and comes back", async () => {
    await open("three");
    await press((await screen.findAllByRole("button", { name: /finer thing/ }))[0]!);
    expect(screen.getByRole("heading", { level: 2, name: "What she thinks with" })).toBeTruthy();
    await escape();
    expect(screen.getByRole("heading", { level: 2, name: "How Athena works here" })).toBeTruthy();
  });
});

describe("while nothing can be read", () => {
  it.each(["one", "two", "three"] as const)("%s says why and offers to try again, and never shows a zero", async (kind) => {
    vi.mocked(api.usageSettings).mockRejectedValue(new DaemonError(500, "bad_request", "The settings are locked."));
    vi.mocked(api.connections).mockRejectedValue(new DaemonError(500, "bad_request", "The accounts are locked."));
    await open(kind);
    expect(await screen.findByText(/The settings are locked\./)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/0 of 0/);
    expect(screen.getAllByRole("button", { name: "Try again" }).length).toBeGreaterThan(0);
  });
});
