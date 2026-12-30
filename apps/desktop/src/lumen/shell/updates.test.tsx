// ADR 0184: the bar's quiet line and Settings' Version, over what the daemon answers.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { UpdateState, UpdateView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { openExternal } from "../../lib/windows";
import { resetMain, useMain } from "../../main/store";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { onSettingsEvent } from "../settings/events";
import { useLabSettings } from "../settings/lab";
import { Bar } from "./Bar";
import { resetShell } from "./state";
import { resetUpdates } from "./updates";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real(), "request", "requestBlob"));

const URL = "https://github.com/xkazm04/athena-muse/releases/tag/v0.2.0";
const newer: UpdateView = { version: "0.1.0", state: "newer", latest: "0.2.0", url: URL, checked_at: "2026-12-28T10:00:00Z" };
const at = (state: UpdateState, more: Partial<UpdateView> = {}): UpdateView => ({ version: "0.1.0", state, ...more });
const answers = (v: UpdateView) => vi.mocked(api.updates).mockResolvedValue(v);

beforeEach(() => {
  localStorage.clear();
  setLocale("en");
  resetMain();
  resetShell();
  resetUpdates();
  useLabSettings.getState().reset();
  vi.mocked(api.usageSettings).mockResolvedValue([{ key: "update_check", label: "", kind: "flag", value: true }]);
});
tidy();

const bar = async () => {
  await act(async () => {
    render(<Bar project={null} stage="home" reply="float" palette="lumen" seal="waiting" blueprint="none" onBlueprintKey={() => undefined} />);
  });
};
const line = () => screen.queryByText("Athena 0.2.0 is out");

describe("the line in the bar", () => {
  it("names the newer version and opens its page, and never takes the focus", async () => {
    answers(newer);
    const typing = document.body.appendChild(document.createElement("input"));
    typing.focus();
    await bar();
    expect(document.activeElement).toBe(typing);
    typing.remove();
    expect(line()!.closest("[role=status], [role=alert], [aria-live]")).toBeNull();
    fireEvent.click(line()!);
    expect(openExternal).toHaveBeenCalledExactlyOnceWith(URL);
  });

  it.each(["development", "off", "local_only", "unread", "current", "failed"] as const)("is not there at %s", async (state) => {
    answers(at(state, { latest: "0.2.0", url: URL }));
    await bar();
    expect(api.updates).toHaveBeenCalled();
    expect(document.querySelector(".lm-update")).toBeNull();
  });

  it("is put away for that version, the next window included, and comes back for the next one", async () => {
    answers(newer);
    await bar();
    fireEvent.click(screen.getByRole("button", { name: "Put the notice of version 0.2.0 away" }));
    expect(line()).toBeNull();
    resetUpdates(); // the window opened anew
    await act(async () => useMain.setState((s) => ({ updatesRev: s.updatesRev + 1 })));
    document.body.innerHTML = "";
    await bar();
    expect(line()).toBeNull();
    answers({ ...newer, latest: "0.3.0" });
    await act(async () => useMain.setState((s) => ({ updatesRev: s.updatesRev + 1 })));
    expect(screen.getByText("Athena 0.3.0 is out")).toBeTruthy();
  });

  it("says it in Arabic", async () => {
    setLocale("ar");
    answers(newer);
    await bar();
    expect(screen.getByText(/صدر الإصدار .*0\.2\.0.* من Athena/)).toBeTruthy();
  });
});

describe("Settings, Version", () => {
  const open = async () => {
    await openShell("#settings/version");
    // the page is loaded when it is first shown
    await waitFor(() => expect(row("version")).toBeTruthy(), { timeout: 15_000 });
  };
  const row = (id: string) => document.querySelector<HTMLElement>(`[data-id="${id}"]`)!;

  it.each([
    ["development", "This copy runs from its source, so nobody is asked about newer versions.", false],
    ["off", "Athena does not look for newer versions.", false],
    ["local_only", "Everything stays on this computer, so nobody is asked about newer versions.", false],
    ["unread", "Athena has not looked yet.", true],
    ["current", "No newer version is out.", true],
    ["failed", "The last look got no answer it could use.", true],
  ] as const)("says where it stands at %s", async (state, words, asks) => {
    answers(at(state));
    await open();
    expect(row("version").textContent).toContain("0.1.0");
    expect(row("version").textContent).toContain(words);
    expect(screen.queryByRole("button", { name: "Look now" }) !== null).toBe(asks);
  });

  it("looks now, says what came and when, and opens the page", async () => {
    answers(at("unread"));
    vi.mocked(api.checkUpdates).mockResolvedValue(newer);
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Look now" }));
    await waitFor(() => expect(row("version").textContent).toMatch(/Athena 0\.2\.0 is out.*Last looked/));
    expect(line()).toBeTruthy(); // in the bar too
    fireEvent.click(within(row("version")).getByRole("button", { name: "Open its page in your browser" }));
    expect(openExternal).toHaveBeenCalledExactlyOnceWith(URL);
  });

  it("shows a refusal beside the button", async () => {
    answers(at("unread"));
    vi.mocked(api.checkUpdates).mockRejectedValue(new DaemonError(400, "bad_request", "It broke."));
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Look now" }));
    expect((await screen.findByText("It broke.")).closest("[role=alert]")).toBeTruthy();
  });

  it("turns the look off, and follows a change made in a chat", async () => {
    answers(at("current"));
    vi.mocked(api.setUsageSetting).mockImplementation(async (key, value) => {
      answers(at("off"));
      return [{ key, label: "", kind: "flag", value: value as boolean }];
    });
    await open();
    const flip = await screen.findByRole("switch", { name: /newer version/ });
    expect(flip.getAttribute("aria-checked")).toBe("true");
    await act(async () => fireEvent.click(flip));
    expect(api.setUsageSetting).toHaveBeenCalledExactlyOnceWith("update_check", false);
    expect(flip.getAttribute("aria-checked")).toBe("false");
    await waitFor(() => expect(row("version").textContent).toContain("Athena does not look for newer versions."));
    await act(async () => onSettingsEvent({ type: "usage" })); // the daemon tells every window of the change made here
    expect(flip.getAttribute("aria-checked")).toBe("false");
    await act(async () => onSettingsEvent({ type: "usage" })); // and then of the one made in the chat
    expect(flip.getAttribute("aria-checked")).toBe("true");
  });
});
