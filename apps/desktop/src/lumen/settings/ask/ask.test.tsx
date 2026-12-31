// Settings in the whole window, over a mocked daemon: found by everyday words, changed where it stands, refused in the
// daemon's own words, and reached by its address. What each control does in its own view: ../settings.test.tsx.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { Look, SettingsView, UsageSetting } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { DaemonError } from "../../../lib/daemon";
import * as windows from "../../../lib/windows";
import { Shell } from "../../../main/App";
import { resetMain, useMain } from "../../../main/store";
import { herIn } from "../../her/testing/quiet";
import { setLocale } from "../../locale/t";
import { useLocalPrefs } from "../../prefs";
import { useConnections } from "../accounts";
import { onSettingsEvent } from "../events";
import { forgetEchoes } from "../echo";
import { setLimit, useLabSettings } from "../lab";
import { useLinks } from "../links";
import { option } from "../testing/option";
import { type Item, ITEMS } from "../types";
import { resetShell, usePoint } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { resetVoiceStatus } from "../../voice/status";
import { pageComes } from "../../motion/turns";
import { useSettings } from "./controls";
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

async function openAt(hash: string, settings = view()) {
  window.location.hash = hash;
  resetMain();
  vi.mocked(api.settings).mockResolvedValue(settings);
  useMain.setState({ spaces: [], spacesLoad: "ready", settings, active: undefined, waiting: [], engine: { engine: "claude_code", model: "", key: "absent", simulated: false } });
  await act(async () => void render(<Shell />));
}
async function open(hash = "#settings", settings = view()) {
  await openAt(hash, settings);
  // the page itself is loaded when it is first shown
  await waitFor(() => expect(document.querySelector(".lm-set")).toBeTruthy(), { timeout: 15_000 });
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
}
const press = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const type = (el: HTMLElement, value: string) => act(async () => void fireEvent.change(el, { target: { value } }));
const escape = () => act(async () => void fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" }));
const row = (id: string) => document.querySelector<HTMLElement>(`[data-id="${id}"]`)!;

beforeEach(() => {
  vi.mocked(api.ledgerActivities).mockResolvedValue({ rows: [], months: [] });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  useKeptSettings.setState({ seen: {}, changes: [] });
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  for (const s of [useConnections, useLinks, useLabSettings]) s.getState().reset();
  resetVoiceStatus();
  forgetEchoes();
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
});

const field = () => screen.getByRole("textbox", { name: "What do you want to change?" });
const map = () => screen.getByRole("navigation", { name: "Every setting" });

it("reads what it shows already anew once the page stands", async () => {
  await useLabSettings.getState().load();
  useMain.setState({ settings: view() });
  const asks = () => [api.settings, api.usageSettings].map((f) => vi.mocked(f).mock.calls.length);
  const before = asks();
  pageComes(9);
  const { unmount } = renderHook(() => useSettings());
  expect(asks()).toEqual(before);
  await act(async () => pageComes(0));
  await waitFor(() => expect(asks()).toEqual(before.map((n) => n + 1)));
  unmount();
});

it("puts the shortcut of her small window among what needs the person when another program has it", async () => {
  vi.mocked(windows.smallShortcut).mockResolvedValue({ keys: "Ctrl+Shift+Space", usual: "Ctrl+Shift+Space", taken: true, free: "Ctrl+Alt+Space" });
  await open();
  expect(await screen.findByText("2 things need you.")).toBeTruthy();
  expect(screen.getByText(/Another program already uses/)).toBeTruthy();
});

describe("the question", () => {
  it("answers with the control itself, and changes it there", async () => {
    vi.mocked(api.setUsageSetting).mockResolvedValue(NIGHT.map((s) => (s.key === "keep_awake" ? { ...s, value: "yes" } : s)));
    await open();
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
    await open();
    await type(field(), "keep the laptop awake");
    const near = await screen.findByRole("region", { name: "Nights" });
    expect([...near.querySelectorAll("[data-id]")].map((x) => x.getAttribute("data-id"))).toEqual(["night_from_hour", "night_until_hour", "night_max_runs"]);
    await press(within(near).getByRole("button", { name: "More: Work at night begins at" }));
    await waitFor(() => expect(api.setUsageSetting).toHaveBeenCalledWith("night_from_hour", 23));
    expect(screen.getByRole("button", { name: /^What she does alone/ }).textContent).toContain("1 here");
  });

  it("says a refusal beside the control, in the daemon's words, and what stands is shown again", async () => {
    vi.mocked(api.setUsageSetting).mockRejectedValue(new DaemonError(400, "bad_request", "Not while a night is running."));
    await open();
    await type(field(), "limits, budgets");
    const flag = await screen.findByRole("switch", { name: "Tell you about limits, budgets and computers that ask to connect" });
    await press(flag);
    expect(await screen.findByText("Not while a night is running.")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Tell you about limits, budgets and computers that ask to connect" }).getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the map for the first letter of a word, which names nothing yet", async () => {
    await open();
    await type(field(), "k");
    expect(screen.queryByText("No setting is called that.")).toBeNull();
    expect(screen.getByRole("button", { name: /^Nights/ })).toBeTruthy();
    await act(async () => void fireEvent.submit(field().closest("form")!));
    expect(screen.queryByRole("button", { name: "Ask Athena" })).toBeNull();
    await type(field(), "ke");
    await waitFor(() => expect(document.querySelector(".lm-set-found, .lm-set-none")).toBeTruthy());
  });

  it("comes in the entrance of the page alone, and by itself on the way back from a part", async () => {
    await open();
    const page = () => document.querySelector<HTMLElement>(".lm-set-ask")!;
    expect(page().dataset.back).toBeUndefined();
    await press(screen.getByRole("button", { name: /^Nights/ }));
    await escape();
    expect(page().dataset.back).toBe("true");
    const css = readFileSync(join(process.cwd(), "src/lumen/settings/ask/ask.css"), "utf8");
    expect(css).not.toMatch(/\n\[data-lumen\] \.lm-set-ask__under \{[^}]*animation:/);
  });

  it("offers to ask her when nothing is called that", async () => {
    await open();
    await type(field(), "elephants");
    expect(await screen.findByText("No setting is called that.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask Athena" })).toBeTruthy();
    // and the whole map stays, to look in
    expect(screen.getByRole("button", { name: /^Nights/ })).toBeTruthy();
  });

  it("says what needs the person, what changed since the last look, and puts it back", async () => {
    useKeptSettings.setState({ seen: { notices: "false" }, changes: [] });
    vi.mocked(api.setUsageSetting).mockResolvedValue(NIGHT);
    await open();
    expect(await screen.findByText("1 thing needs you.")).toBeTruthy(); // her engine is chosen; the name is not told
    const told = (await screen.findByText(/it was Off/)).closest("li")!;
    await press(within(told).getByRole("button", { name: "Put it back" }));
    expect(api.setUsageSetting).toHaveBeenCalledWith("notices", false);
  });
});

describe("everything there is", () => {
  it("names every group and its parts, and tells how one stands only when it is pointed at", async () => {
    await open();
    expect(document.querySelectorAll(".lm-set-map section")).toHaveLength(6);
    expect(document.querySelector(".lm-set-map > p")!.textContent).toBe("");
    fireEvent.pointerEnter(screen.getByRole("button", { name: /^What she does alone/ }));
    await waitFor(() => expect(document.querySelector(".lm-set-map > p")!.textContent).toContain("3 runs a night"));
  });

  it("opens the part that was pressed, walks the others with the arrows, and Escape leads out", async () => {
    await open();
    await press(screen.getByRole("button", { name: /^Nights/ }));
    expect(screen.getByRole("heading", { level: 2, name: "What she does alone" })).toBeTruthy();
    expect(window.location.hash).toBe("#settings/lab");
    const tab = () => screen.getByRole("tab", { selected: true });
    expect(tab().textContent).toBe("Nights");
    act(() => tab().focus());
    await act(async () => void fireEvent.keyDown(tab(), { key: "ArrowRight" }));
    expect(tab().textContent).toBe("New"); // a setting this window has no words for is there all the same
    expect(row("brand_new").textContent).toContain("Something this window has no words for");
    await escape(); // out of the group, not into the part before
    expect(window.location.hash).toBe("#settings");
    expect(field()).toBeTruthy();
  });

  it("lights the part that was pressed over what is in it too, and no other", async () => {
    await open();
    const lit = () => [...document.querySelectorAll(".lm-set-part[data-here] > h3")].map((x) => x.textContent);
    for (const name of ["New", "Nights"]) {
      if (window.location.hash === "#settings") await press(within(map()).getByRole("button", { name }));
      else await press(screen.getByRole("tab", { name }));
      expect(document.querySelectorAll(".lm-set-part > h3")).toHaveLength(2); // both fit, so both are shown
      expect(screen.getByRole("tab", { selected: true }).textContent).toBe(name);
      expect(lit()).toEqual([name]);
    }
    // one rule for both places, lit and not: they cannot come to say two things
    const css = readFileSync(join(process.cwd(), "src/lumen/settings/ask/ask.css"), "utf8");
    expect(css).toMatch(/\.lm-set-parts button,\s*\[data-lumen\] \.lm-set-part > h3 \{\s*color: var\(--lm-mt-dim\);/);
    expect(css).toMatch(/\[aria-selected="true"\]\),\s*\[data-lumen\] \.lm-set-part\[data-here\] > h3 \{\s*color: var\(--lm-mt-hot\);/);
    expect(css.match(/\.lm-set-part(\[data-here\])? > h3 \{[^}]*(?<![-\w])color:/g)).toHaveLength(2);
  });

  it("keeps the presses of a number together", async () => {
    vi.mocked(api.setUsageSetting).mockResolvedValue(NIGHT.map((s) => (s.key === "night_max_runs" ? { ...s, value: 5 } : s)));
    await open("#settings/lab");
    const more = screen.getByRole("button", { name: "More: Runs of agents in one night, at most" });
    await press(more);
    await press(more);
    await waitFor(() => expect(api.setUsageSetting).toHaveBeenCalledWith("night_max_runs", 5));
    expect(api.setUsageSetting).toHaveBeenCalledTimes(1);
  });

  it("refuses a number out of its range before it is sent", async () => {
    await open("#settings/lab");
    const amount = within(row("night_max_runs")).getByRole("textbox");
    fireEvent.focus(amount);
    await type(amount, "99");
    await act(async () => void fireEvent.blur(amount));
    expect(screen.getByText("It takes 1 to 20.")).toBeTruthy();
    expect(api.setUsageSetting).not.toHaveBeenCalled();
  });

  it("tells how a thing works when it is asked", async () => {
    await open("#settings/accounts");
    const how = screen.getAllByRole("button", { name: "How this works" })[0]!;
    expect(how.getAttribute("aria-expanded")).toBe("false");
    expect(document.body.textContent).not.toContain("Athena reads the accounts you connect");
    await press(how);
    expect(document.body.textContent).toContain("Athena reads the accounts you connect");
  });
});

describe("what stands on Athena's own page", () => {
  it.each(["call me something else", "she writes too long", "she should not speak first"])("“%s” leads there", async (words) => {
    await open();
    await type(field(), words);
    const found = await waitFor(() => document.querySelector<HTMLElement>(".lm-set-found")!);
    expect(found.textContent).toContain("How she writes, and what she calls you");
    await press(found.querySelector<HTMLElement>(".lm-set-go")!);
    expect(window.location.hash).toBe("#athena/us");
  });
});

describe("pointing at something for the question to her", () => {
  /** Presses the crosshair of the dock, then the thing: what the question names after it. */
  const pointAt = async (el: Element | null) => {
    await press(screen.getByRole("button", { name: "Point at something on the stage" }));
    await press(el as HTMLElement);
    expect(usePoint.getState().pointing).toBe(false);
    return usePoint.getState().refs.map((r) => r.label);
  };

  it("names a part, a setting, one with the page to itself and an answer, and opens or changes none of them", async () => {
    await open();
    expect(await pointAt(within(map()).getByRole("button", { name: /^Nights/ }))).toEqual(["Nights"]);
    expect(window.location.hash).toBe("#settings");
    await press(within(map()).getByRole("button", { name: /^Nights/ }));
    expect(await pointAt(within(row("night_max_runs")).getByRole("button", { name: /^More/ }))).toContain("Runs of agents in one night, at most");
    await press(screen.getByRole("button", { name: "Back" }));
    await type(field(), "limits, budgets");
    expect(await pointAt(await screen.findByRole("switch", { name: "Tell you about limits, budgets and computers that ask to connect" }))).toContain("Tell you about limits, budgets and computers that ask to connect");
    expect(api.setUsageSetting).not.toHaveBeenCalled();
    cleanup();
    await open("#settings/links");
    expect(await pointAt(document.querySelector(".lm-set-one"))).toContain("Connected apps");
  });
});

describe("the address", () => {
  // from everywhere in the app: each name opens the thing itself, or the page it has moved to
  const OPENS: Record<Item, string> = {
    engine: "engine",
    manner: "manner",
    voice: "speak",
    accounts: "account.gmail",
    lab: "lab_ahead",
    look: "type_scale",
    data: "retention",
    version: "version",
    links: "Connected apps",
    people: "Projects you share",
    spend: "#monitoring",
    costs: "#monitoring",
    who: "Who does what",
  };
  it.each(ITEMS)("#settings/%s", async (item) => {
    vi.mocked(api.usageSettings).mockResolvedValue([...NIGHT, { key: "lab_ahead", label: "Draft ahead", kind: "flag", value: true, default: true }]);
    vi.mocked(api.updates).mockResolvedValue({ version: "0.1.0", state: "development" });
    const to = OPENS[item];
    if (to.startsWith("#")) {
      await openAt(`#settings/${item}`);
      return waitFor(() => expect(window.location.hash).toBe(to));
    }
    await open(`#settings/${item}`);
    if (item === "links" || item === "people" || item === "who") expect(await screen.findByRole("heading", { level: 2, name: to })).toBeTruthy();
    else await waitFor(() => expect(row(to)).toBeTruthy());
    expect(window.location.hash).toBe(`#settings/${item}`);
    await escape();
    expect(window.location.hash).toBe("#settings");
  });

  it("says a name that no setting has, and shows everything", async () => {
    await open("#settings/nope");
    expect(screen.getByText(/nope/)).toBeTruthy();
    expect(map()).toBeTruthy();
  });
});

describe("a change", () => {
  type Fiber = { memoizedProps: object; alternate: Fiber | null };
  /** What an element was drawn with, now and the time before: another object each time its component draws. */
  const drawnWith = (el: Element) => {
    const fiber = (el as unknown as Record<string, Fiber>)[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))!]!;
    return [fiber.memoizedProps, fiber.alternate?.memoizedProps];
  };
  /** Which of `els` are drawn again while `work` is done. */
  const drawn = async (els: Element[], work: () => Promise<unknown>) => {
    const before = els.map(drawnWith);
    await work();
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    return els.filter((el, i) => drawnWith(el).some((p) => p && !before[i]!.includes(p)));
  };
  const other = (key: string, value: boolean | string) => NIGHT.map((s) => (s.key === key ? { ...s, value } : { ...s }));

  it("draws the row it was made in, and none beside it", async () => {
    vi.mocked(api.setUsageSetting).mockResolvedValue(other("keep_awake", "yes"));
    await open("#settings/lab");
    const rows = [...document.querySelectorAll(".lm-set-row")];
    expect(rows.length).toBeGreaterThan(3);
    const seen = await drawn(rows, () => press(within(row("keep_awake")).getByRole("radio", { name: /Yes/ })));
    expect(within(row("keep_awake")).getByRole("radio", { name: /Yes/ }).getAttribute("aria-checked")).toBe("true");
    expect(seen.map((x) => x.getAttribute("data-id"))).toEqual(["keep_awake"]);
  });

  it("is not read again when the daemon tells this window of it, and one made elsewhere is", async () => {
    vi.mocked(api.setUsageSetting).mockResolvedValue(other("keep_awake", "yes"));
    await open("#settings/lab");
    const read = vi.mocked(api.usageSettings);
    read.mockClear();
    await press(within(row("keep_awake")).getByRole("radio", { name: /Yes/ }));
    await act(async () => onSettingsEvent({ type: "usage" }));
    expect(read).not.toHaveBeenCalled();
    read.mockResolvedValue(other("keep_awake", "no"));
    await act(async () => onSettingsEvent({ type: "usage" }));
    expect(read).toHaveBeenCalledTimes(1);
    expect(within(row("keep_awake")).getByRole("radio", { name: /No/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("that was refused leaves the next one to be heard", async () => {
    vi.mocked(api.setUsageSetting).mockRejectedValue(new DaemonError(400, "bad_request", "Not now."));
    await open("#settings/lab");
    const read = vi.mocked(api.usageSettings);
    await press(within(row("keep_awake")).getByRole("radio", { name: /Yes/ }));
    read.mockClear();
    await act(async () => onSettingsEvent({ type: "usage" }));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("made while another is on its way ends in what the daemon then has", async () => {
    const answers: ((v: UsageSetting[]) => void)[] = [];
    vi.mocked(api.setUsageSetting).mockImplementation(() => new Promise((r) => void answers.push(r)));
    await open();
    const read = vi.mocked(api.usageSettings);
    read.mockClear();
    read.mockResolvedValue(NIGHT.map((s) => (s.key === "notices" ? { ...s, value: false } : s.key === "keep_awake" ? { ...s, value: "yes" } : s)));
    const both = [setLimit("keep_awake", "yes"), setLimit("notices", false)];
    await act(async () => {
      answers[1]!(NIGHT.map((s) => (s.key === "notices" ? { ...s, value: false } : s.key === "keep_awake" ? { ...s, value: "yes" } : s)));
      answers[0]!(other("keep_awake", "yes")); // asked first, answered last: it knows nothing of the second
      await Promise.all(both);
    });
    await waitFor(() => expect(useLabSettings.getState().value!.find((s) => s.key === "notices")!.value).toBe(false));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("of the look builds on the look as it is now, in a row that was not drawn since", async () => {
    vi.mocked(api.setLook).mockImplementation(async (patch) => view({ look: { ...useMain.getState().settings!.look, ...patch } as Look }));
    await open("#settings/look");
    await press(within(row("type_scale")).getAllByRole("radio").at(-1)!);
    const scale = useMain.getState().settings!.look.type_scale;
    expect(scale).not.toBe("standard");
    // what is seen at once, before the daemon has answered
    const painted: (string | null)[] = [];
    vi.mocked(api.setLook).mockImplementation(async (patch) => {
      painted.push(document.documentElement.getAttribute("data-type-scale"));
      return view({ look: { ...useMain.getState().settings!.look, ...patch } as Look });
    });
    await press(within(row("effects")).getAllByRole("radio").at(-1)!);
    expect(painted).toEqual([scale]);
  });

  it("of a letter in the question reads and draws nothing of what is open in the page around it", async () => {
    await open();
    const page = document.querySelector(".lm-set")!;
    const ask = document.querySelector(".lm-set-ask")!;
    expect(await drawn([page, ask], () => type(field(), "elephants"))).toEqual([ask]);
    await press(within(map()).getByRole("button", { name: /^Nights/ }));
    await escape();
    expect((field() as HTMLInputElement).value).toBe("elephants"); // and it is there on the way back
  });
});

describe("a sign-in made in a terminal", () => {
  it("is asked about again as the person comes back to the window, and only while Settings is open", async () => {
    await open();
    const read = vi.mocked(api.settings);
    read.mockClear();
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(read).toHaveBeenCalledTimes(1);
    cleanup();
    window.dispatchEvent(new Event("focus"));
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("while nothing can be read", () => {
  it("says why and offers to try again, and never shows a zero", async () => {
    vi.mocked(api.usageSettings).mockRejectedValue(new DaemonError(500, "bad_request", "The settings are locked."));
    vi.mocked(api.connections).mockRejectedValue(new DaemonError(500, "bad_request", "The accounts are locked."));
    await open();
    expect(await screen.findByText(/The settings are locked\./)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/0 of 0/);
    expect(screen.getAllByRole("button", { name: "Try again" }).length).toBeGreaterThan(0);
  });
});
