// Her small window as a person uses it: the line, her answer, what leads to the main window, and when it goes.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card, EngineStatus, HomeView, HomeWait, SettingsView, SpaceSummary, TurnEvent, VoiceStatus } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import * as windows from "../../lib/windows";
import { markSkipped } from "../../main/firstRun";
import { t } from "../locale/t";
import { resetTalk } from "../partner/live";
import { useDrafts } from "../shell/drafts";
import { useComing } from "../shell/turn";
import { resetHold, setMicForTest } from "../voice/hold";
import { useVoiceStatus } from "../voice/status";
import { Small } from "./Small";
import { ANSWER_STAYS_MS, comes, heard, putAway, resetSmall } from "./store";

vi.mock("../../lib/windows", async (real) => ({ ...(await real<object>()), openInMain: vi.fn(), hideThisWindow: vi.fn(), smallHeight: vi.fn(), startDrag: vi.fn() }));

const project = (id: string, name: string, used: string) => ({ id, name, brief: "", apps: [], hue: 0, created: used, updated: used, used, counts: { episodes: 0, facts: 0 } }) as unknown as SpaceSummary;
const card = (id: string, state = "waiting") => ({ id, space_id: "spc_1", action: "send_mail", label: "Send the files to the printer", args: {}, state, created: "2026-12-31T08:00:00Z" }) as unknown as Card;
const wait = (ref: string, title: string): HomeWait => ({ kind: "card", space_id: "spc_1", ref, title, since: "2026-12-30T08:00:00Z" }) as HomeWait;
const home = (...waits: HomeWait[]) => ({ waits, waits_total: waits.length, waits_in: {}, finds: [], done: [], going: [], next: [] }) as unknown as HomeView;
const voice = (engine: "off" | "local") => ({ hear: { engine, state: "ready" }, speak: { engine: "off", state: "ready" }, voices: [] }) as unknown as VoiceStatus;
/** An engine that answers, so the two of them have met. */
const ready = { provider: "simulated", simulated: true, ready: true } as unknown as EngineStatus;

let tell: ((e: TurnEvent) => void) | null = null;
let over: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(daemon, "getConnection").mockResolvedValue({ base: "", token: "" } as never);
  vi.spyOn(api, "engine").mockResolvedValue(ready);
  vi.spyOn(api, "settings").mockResolvedValue({ look: { theme: "auto", type_scale: "standard", motion: "system", palette: "lumen" }, locale: { locale: "en" } } as unknown as SettingsView);
  vi.spyOn(api, "spaces").mockResolvedValue([project("spc_1", "Garden zine", "2026-12-30"), project("spc_2", "Taxes", "2026-12-31")]);
  vi.spyOn(api, "home").mockResolvedValue(home());
  vi.spyOn(api, "voiceStatus").mockResolvedValue(voice("off"));
  vi.spyOn(api, "cards").mockResolvedValue([card("c1")]);
  vi.spyOn(daemon, "streamRun").mockImplementation(async (_body, on) => {
    tell = on as (e: TurnEvent) => void;
    await new Promise<void>((done) => (over = done));
  });
});
afterEach(() => {
  cleanup();
  over?.();
  tell = over = null;
  resetSmall();
  resetHold();
  setMicForTest(null);
  useVoiceStatus.setState({ status: null, why: "", loaded: false });
  resetTalk();
  useDrafts.setState({ texts: {} });
  useComing.setState({ turns: {} });
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const line = () => screen.getByRole<HTMLInputElement>("textbox");
const button = (name: string) => screen.getByRole("button", { name });
const open = async () => act(async () => void render(<Small />));
const press = (name: string) => act(async () => void fireEvent.click(button(name)));
async function ask(words: string) {
  fireEvent.change(line(), { target: { value: words } });
  await act(async () => void fireEvent.submit(line()));
}
const comes_ = (...events: object[]) => act(async () => events.forEach((e) => tell!(e as TurnEvent)));
const START = { type: "start", turn_id: "t1", simulated: true };
async function answered(text = "On the twelfth.", ...more: object[]) {
  await ask("When does the printer want the files?");
  await comes_(START, { type: "focus", focus: { kind: "project", space_id: "spc_1" } }, { type: "text", delta: text }, ...more, { type: "done" });
  await act(async () => over!());
}

describe("the line", () => {
  it("is ready to type in, and sends what is written to where Home sends it", async () => {
    await open();
    expect(document.activeElement).toBe(line());
    expect(line().placeholder).toBe("Say anything");
    expect(button(t("ask.send"))).toHaveProperty("disabled", true);
    await ask("When does the printer want the files?");
    const body = vi.mocked(daemon.streamRun).mock.calls[0]![0] as { text: string; space_id?: string };
    expect(body.text).toBe("When does the printer want the files?");
    expect(body.space_id ?? "").toBe("");
    expect(line().value).toBe("");
    expect(line().placeholder).toBe("When does the printer want the files?");
  });

  it("never keeps a key, and says where one belongs", async () => {
    await open();
    fireEvent.change(line(), { target: { value: `sk-ant-api03-${"a1B2".repeat(20)}` } });
    expect(line().value).toBe("");
    expect(screen.getByRole("alert").textContent).toContain(t("codes.keys.in_words"));
    expect(JSON.stringify(localStorage)).not.toContain("sk-ant");
  });

  it("says when she cannot be reached, and tries again", async () => {
    vi.mocked(daemon.getConnection).mockRejectedValueOnce(new Error("no"));
    const again = vi.spyOn(daemon, "retryService").mockResolvedValue(undefined as never);
    await open();
    expect(screen.getByRole("alert")).toBeTruthy();
    await press(t("service.retry"));
    expect(again).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("her answer", () => {
  it("stands under the line, labelled when it is simulated, with the way to all of it", async () => {
    await open();
    await answered();
    expect(screen.getAllByText("On the twelfth.")).not.toHaveLength(0);
    expect(screen.getByText(t("voice.simulated"))).toBeTruthy();
    await press("Open in the window");
    expect(windows.openInMain).toHaveBeenCalledWith({ talk: true });
  });

  it("names the project she took it for, and one press makes it another", async () => {
    const set = vi.spyOn(api, "setPartnerFocus").mockResolvedValue({ focus: { kind: "project", space_id: "spc_2" } } as never);
    await open();
    await answered();
    await press(t("partner.about.change", { what: "Garden zine" }));
    const choices = within(screen.getByRole("group", { name: t("partner.about.ask") })).getAllByRole("button");
    expect(choices.map((c) => c.textContent)).toEqual([t("partner.about.free"), t("partner.about.projects"), t("partner.about.new"), "Taxes", "Garden zine"]);
    await act(async () => void fireEvent.click(choices[3]!));
    expect(set).toHaveBeenCalledWith("t1", { kind: "project", space_id: "spc_2" });
    expect(button(t("partner.about.change", { what: "Taxes" }))).toBeTruthy();
  });

  it("shows a card she filed without a signature: it is opened in the main window", async () => {
    await open();
    await answered("I wrote the message.", { type: "card", card: card("c1") });
    expect(screen.getByText("Send the files to the printer")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /sign/i })).toBeNull();
    await press("Look at it");
    expect(windows.openInMain).toHaveBeenCalledWith({ thing: { kind: "card", space_id: "spc_1", ref: "c1" } });
    act(() => heard({ type: "card_resolved", card: card("c1", "approved") } as never));
    expect(screen.queryByRole("button", { name: "Look at it" })).toBeNull();
  });
});

describe("it goes", () => {
  const leave = async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    vi.useFakeTimers();
    fireEvent.blur(window);
    await act(async () => void vi.advanceTimersByTime(500));
    vi.useRealTimers();
  };

  it("with a click elsewhere, but not over words that are not sent", async () => {
    await open();
    fireEvent.change(line(), { target: { value: "half a thou" } });
    await leave();
    expect(windows.hideThisWindow).not.toHaveBeenCalled();
    fireEvent.change(line(), { target: { value: "" } });
    await leave();
    expect(windows.hideThisWindow).toHaveBeenCalledTimes(1);
  });

  it("not while she writes", async () => {
    await open();
    await ask("When?");
    await leave();
    expect(windows.hideThisWindow).not.toHaveBeenCalled();
  });

  it("with Esc, and the words are there the next time", async () => {
    await open();
    fireEvent.change(line(), { target: { value: "half a thou" } });
    fireEvent.keyDown(line(), { key: "Escape" });
    expect(windows.hideThisWindow).toHaveBeenCalledTimes(1);
    act(() => comes());
    expect(line().value).toBe("half a thou");
  });

  it("with its answer, which stays a while for who comes back at once", async () => {
    await open();
    await answered();
    act(() => putAway(1000));
    act(() => comes(1000 + ANSWER_STAYS_MS));
    expect(screen.queryAllByText("On the twelfth.")).not.toHaveLength(0);
    act(() => putAway(1000));
    act(() => comes(1001 + ANSWER_STAYS_MS));
    expect(screen.queryAllByText("On the twelfth.")).toHaveLength(0);
    expect(line().placeholder).toBe("Say anything");
  });
});

describe("what waits", () => {
  beforeEach(() => void vi.mocked(api.home).mockResolvedValue(home(wait("c1", "Send the files to the printer"), wait("c2", "Order the paper"))));

  it("is a bead on her line, the first of it told, and opened in the main window", async () => {
    await open();
    expect(within(screen.getByRole("group", { name: t("home.waits") })).getAllByRole("button")).toHaveLength(2);
    expect(screen.getByText("Send the files to the printer")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /sign/i })).toBeNull();
    await press("Look at it");
    expect(windows.openInMain).toHaveBeenCalledWith({ thing: { kind: "card", space_id: "spc_1", ref: "c1" } });
  });

  it("is quiet for the day after not now: nothing more until it is called again, and then the next", async () => {
    await open();
    await press(t("home.do.later"));
    expect(screen.queryByText("Send the files to the printer")).toBeNull();
    expect(screen.queryByText("Order the paper")).toBeNull();
    // the bead stays, and tells it when it is asked
    await press("Send the files to the printer");
    expect(screen.getByText("Send the files to the printer")).toBeTruthy();
    await act(async () => (putAway(), comes()));
    expect(screen.getByText("Order the paper")).toBeTruthy();
  });

  it("gives way to her answer", async () => {
    await open();
    await answered();
    expect(screen.queryByText("Send the files to the printer")).toBeNull();
    expect(document.querySelectorAll(".lm-small__her i")).toHaveLength(2);
  });
});

describe("the shortcut, held", () => {
  const hold = (on: boolean, was = false) => act(async () => void window.dispatchEvent(new CustomEvent("athena:hold", { detail: { on, was } })));

  it("listens while the microphone is on, and what was heard waits for Enter", async () => {
    vi.mocked(api.voiceStatus).mockResolvedValue(voice("local"));
    vi.spyOn(api, "hear").mockResolvedValue({ heard: true, sound: true, text: "call the printer" } as never);
    setMicForTest(async () => ({ stream: {}, stop: () => ({ chunks: [new Float32Array(16000)], hz: 16000 }), cancel: () => undefined }) as never);
    await open();
    fireEvent.change(line(), { target: { value: "Tomorrow" } });
    await hold(true);
    expect(line().placeholder).toBe(t("voice.hear.listening"));
    await hold(false);
    expect(line().value).toBe("Tomorrow call the printer");
    expect(daemon.streamRun).not.toHaveBeenCalled();
  });

  it("does nothing while hearing is off, and puts away the window they were in when it is let go", async () => {
    await open();
    expect(screen.queryByRole("button", { name: t("voice.mic.label") })).toBeNull();
    await hold(true, true);
    expect(line().placeholder).toBe("Say anything");
    await hold(false, true);
    expect(windows.hideThisWindow).toHaveBeenCalledTimes(1);
  });
});

it("where the two have not met, it leads to where they do, and knows when they did", async () => {
  vi.mocked(api.engine).mockResolvedValue({ engine: "muse", key: "absent" } as unknown as EngineStatus);
  await open();
  await press("Meet Athena");
  expect(windows.openInMain).toHaveBeenCalledWith({ talk: true });
  markSkipped();
  await act(async () => comes());
  expect(screen.queryByRole("button", { name: "Meet Athena" })).toBeNull();
});
