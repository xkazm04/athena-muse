// Her small window as a person uses it: the line, her answer, what leads to the main window, and when it goes.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card, EngineStatus, SettingsView, SpaceSummary, TurnEvent } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import * as windows from "../../lib/windows";
import { t } from "../locale/t";
import { resetTalk } from "../partner/live";
import { useDrafts } from "../shell/drafts";
import { useComing } from "../shell/turn";
import { Small } from "./Small";
import { ANSWER_STAYS_MS, comes, heard, putAway, resetSmall, useSmall } from "./store";

vi.mock("../../lib/windows", async (real) => ({ ...(await real<object>()), openInMain: vi.fn(), hideThisWindow: vi.fn(), smallHeight: vi.fn(), startDrag: vi.fn() }));

const project = (id: string, name: string, used: string) => ({ id, name, brief: "", apps: [], hue: 0, created: used, updated: used, used, counts: { episodes: 0, facts: 0 } }) as unknown as SpaceSummary;
const card = (id: string, state = "waiting") => ({ id, space_id: "spc_1", action: "send_mail", label: "Send the files to the printer", args: {}, state, created: "2026-12-31T08:00:00Z" }) as unknown as Card;
/** An engine that answers, so the two of them have met. */
const ready = { provider: "simulated", simulated: true, ready: true } as unknown as EngineStatus;

let tell: ((e: TurnEvent) => void) | null = null;
let over: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("athena.lumen.met", "1");
  vi.spyOn(daemon, "getConnection").mockResolvedValue({ base: "", token: "" } as never);
  vi.spyOn(api, "engine").mockResolvedValue(ready);
  vi.spyOn(api, "settings").mockResolvedValue({ look: { theme: "auto", type_scale: "standard", motion: "system", palette: "lumen" }, locale: { locale: "en" } } as unknown as SettingsView);
  vi.spyOn(api, "spaces").mockResolvedValue([project("spc_1", "Garden zine", "2026-12-30"), project("spc_2", "Taxes", "2026-12-31")]);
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

it("where the two have not met, it leads to where they do", async () => {
  await open();
  act(() => useSmall.setState({ unmet: true }));
  await press("Meet Athena");
  expect(windows.openInMain).toHaveBeenCalledWith({ talk: true });
});
